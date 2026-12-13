import { withSqlTrace } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { dbQuery, withTransaction } from "@/lib/db";
import { getSessionUser, getWorkspaceMembership } from "@/lib/auth";
import { formatPgError } from "@/lib/pg-error";

export async function GET(req: NextRequest) {
  return withSqlTrace(async (_traceReq: Request) => {
    try {
      const user = await getSessionUser();
      if (!user) return NextResponse.json({ error: "Silakan login dulu." }, { status: 401 });

      const workspaceId = Number(req.nextUrl.searchParams.get("workspaceId"));
      const membership = await getWorkspaceMembership(workspaceId, user.user_id);
      if (!membership) return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });

      const iuranRes = await dbQuery<{
        iuran_id: number;
        category_id: number;
        nama_kategori: string;
        nama: string;
        amount_per_member: number;
        tenggat: string;
        status: string;
        total_peserta: number;
        peserta_lunas: number;
        peserta_belum: number;
        dana_terkumpul: number;
        total_piutang: number;
      }>(
        `SELECT
            i.iuran_id::int,
            i.category_id::int,
            c.nama                                                                      AS nama_kategori,
            i.nama,
            i.amount_per_member::float8                                                 AS amount_per_member,
            TO_CHAR(i.tenggat, 'YYYY-MM-DD')                                            AS tenggat,
            i.status,
            COUNT(ishare.user_id)::int                                                  AS total_peserta,
            COUNT(CASE WHEN ishare.status = 'LUNAS' THEN 1 END)::int                    AS peserta_lunas,
            COUNT(CASE WHEN ishare.status = 'BELUM' THEN 1 END)::int                    AS peserta_belum,
            COALESCE(SUM(CASE WHEN ishare.status = 'LUNAS' THEN i.amount_per_member ELSE 0 END), 0)::float8 AS dana_terkumpul,
            COALESCE(SUM(CASE WHEN ishare.status = 'BELUM' THEN i.amount_per_member ELSE 0 END), 0)::float8 AS total_piutang
         FROM iuran i
         JOIN categories c ON c.category_id = i.category_id
         LEFT JOIN iuran_shares ishare ON ishare.iuran_id = i.iuran_id
         WHERE c.workspace_id = $1
         GROUP BY i.iuran_id, c.nama
         ORDER BY i.status ASC, i.tenggat ASC`,
        [workspaceId],
        "Rekap iuran organisasi (GROUP BY)"
      );

      // Tanggal lunas & admin penanda diturunkan lewat JOIN transactions (3NF Opsi 1A)
      const sharesRes = await dbQuery<{
        iuran_id: number;
        user_id: number;
        nama_peserta: string;
        email_peserta: string;
        status: string;
        transaction_id: number | null;
        tanggal_lunas: string | null;
        ditandai_oleh: string | null;
      }>(
        `SELECT
            ishare.iuran_id::int,
            ishare.user_id::int,
            u_p.nama                                AS nama_peserta,
            u_p.email                               AS email_peserta,
            ishare.status,
            ishare.transaction_id::int,
            TO_CHAR(t.tanggal, 'YYYY-MM-DD')        AS tanggal_lunas,
            u_a.nama                                AS ditandai_oleh
         FROM iuran_shares ishare
         JOIN iuran i          ON i.iuran_id = ishare.iuran_id
         JOIN categories c     ON c.category_id = i.category_id
         JOIN users u_p        ON u_p.user_id = ishare.user_id
         LEFT JOIN transactions t ON t.transaction_id = ishare.transaction_id
         LEFT JOIN users u_a   ON u_a.user_id = t.created_by
         WHERE c.workspace_id = $1
         ORDER BY ishare.status ASC, u_p.nama ASC`,
        [workspaceId],
        "Daftar peserta iuran + tanggal lunas via JOIN transactions (3NF)"
      );

      const sharesByIuran = new Map<number, typeof sharesRes.rows>();
      for (const s of sharesRes.rows) {
        const list = sharesByIuran.get(s.iuran_id) ?? [];
        list.push(s);
        sharesByIuran.set(s.iuran_id, list);
      }

      return NextResponse.json({
        iuran: iuranRes.rows.map((item) => ({
          ...item,
          shares: sharesByIuran.get(item.iuran_id) ?? [],
        })),
      });
    } catch (err) {
      const formatted = formatPgError(err);
      return NextResponse.json({ error: formatted.message }, { status: formatted.status });
    }
  })(req);
}

// Buat iuran baru + generate iuran_shares untuk peserta yang dipilih (Transaksi Atomik)
export async function POST(req: NextRequest) {
  return withSqlTrace(async (_traceReq: Request) => {
    try {
      const user = await getSessionUser();
      if (!user) return NextResponse.json({ error: "Silakan login dulu." }, { status: 401 });

      const body = await req.json();
      const workspaceId = Number(body.workspace_id);
      const categoryId = Number(body.category_id);
      const nama = String(body.nama || "").trim();
      const amountPerMember = Number(body.amount_per_member);
      const tenggat = String(body.tenggat || "");
      const memberIds: number[] = Array.isArray(body.member_ids)
        ? body.member_ids.map(Number).filter((n: number) => n > 0)
        : [];

      const membership = await getWorkspaceMembership(workspaceId, user.user_id);
      if (!membership || membership.role !== "ADMIN" || membership.tipe !== "ORGANISASI") {
        return NextResponse.json(
          { error: "Hanya ADMIN organisasi yang dapat membuat iuran." },
          { status: 403 }
        );
      }
      if (!membership.iuran_aktif) {
        return NextResponse.json(
          { error: "Fitur iuran sedang nonaktif pada organisasi ini. Aktifkan dulu di pengaturan organisasi." },
          { status: 400 }
        );
      }
      if (!nama || !tenggat || memberIds.length === 0) {
        return NextResponse.json(
          { error: "Nama iuran, tenggat, dan minimal 1 peserta wajib diisi." },
          { status: 400 }
        );
      }

      const iuranId = await withTransaction("Buat Iuran + Tagihan Peserta", async (tx) => {
        const catRes = await tx.query<{ tipe: string; workspace_id: number }>(
          `SELECT tipe, workspace_id::int FROM categories WHERE category_id = $1`,
          [categoryId],
          "Validasi kategori INCOME tujuan iuran"
        );
        if (
          catRes.rowCount === 0 ||
          catRes.rows[0].workspace_id !== workspaceId ||
          catRes.rows[0].tipe !== "INCOME"
        ) {
          throw new Error("Kategori tujuan iuran harus bertipe INCOME milik organisasi ini.");
        }

        const insIuran = await tx.query<{ iuran_id: number }>(
          `INSERT INTO iuran (category_id, nama, amount_per_member, tenggat, status, created_by)
           VALUES ($1, $2, $3, $4::DATE, 'OPEN', $5)
           RETURNING iuran_id::int`,
          [categoryId, nama, amountPerMember, tenggat, user.user_id],
          "Insert header iuran"
        );
        const createdId = insIuran.rows[0].iuran_id;

        for (const uid of memberIds) {
          await tx.query(
            `INSERT INTO iuran_shares (iuran_id, user_id, status, transaction_id)
             VALUES ($1, $2, 'BELUM', NULL)`,
            [createdId, uid],
            `Buat tagihan iuran untuk user #${uid}`
          );
        }
        return createdId;
      });

      return NextResponse.json({ iuran_id: iuranId }, { status: 201 });
    } catch (err) {
      const formatted = formatPgError(err);
      const status = formatted.code ? formatted.status : 400;
      return NextResponse.json(
        { error: formatted.message, constraint: formatted.constraint },
        { status }
      );
    }
  })(req);
}

// Tandai LUNAS secara Atomik (BEGIN / COMMIT / ROLLBACK):
// 1. Tolak pelunasan ganda
// 2. Insert transaksi INCOME APPROVED (sumber tanggal lunas & admin penanda)
// 3. Update iuran_shares -> LUNAS + transaction_id
// 4. Jika semua peserta LUNAS -> update iuran.status = 'SETTLED'
export async function PATCH(req: NextRequest) {
  return withSqlTrace(async (_traceReq: Request) => {
    try {
      const user = await getSessionUser();
      if (!user) return NextResponse.json({ error: "Silakan login dulu." }, { status: 401 });

      const body = await req.json();
      const iuranId = Number(body.iuran_id);
      const targetUserId = Number(body.user_id);
      const tanggalLunas =
        String(body.tanggal || "").trim() || new Date().toISOString().slice(0, 10);

      const result = await withTransaction("Pelunasan Iuran Atomik", async (tx) => {
        const infoRes = await tx.query<{
          workspace_id: number;
          category_id: number;
          nama_iuran: string;
          amount_per_member: number;
          iuran_status: string;
          share_status: string;
          nama_peserta: string;
        }>(
          `SELECT c.workspace_id::int, i.category_id::int, i.nama AS nama_iuran,
                  i.amount_per_member::float8, i.status AS iuran_status,
                  ishare.status AS share_status, u.nama AS nama_peserta
           FROM iuran_shares ishare
           JOIN iuran i ON i.iuran_id = ishare.iuran_id
           JOIN categories c ON c.category_id = i.category_id
           JOIN users u ON u.user_id = ishare.user_id
           WHERE ishare.iuran_id = $1 AND ishare.user_id = $2`,
          [iuranId, targetUserId],
          "Cek status tagihan peserta"
        );

        if (infoRes.rowCount === 0) throw new Error("Tagihan peserta tidak ditemukan.");
        const info = infoRes.rows[0];

        const membership = await getWorkspaceMembership(info.workspace_id, user.user_id, tx.query);
        if (!membership || membership.role !== "ADMIN") {
          throw new Error("Hanya ADMIN organisasi yang dapat menandai iuran LUNAS.");
        }
        if (info.iuran_status !== "OPEN") {
          throw new Error(`Iuran ini berstatus ${info.iuran_status} sehingga tidak bisa dilunasi.`);
        }
        if (info.share_status === "LUNAS") {
          throw new Error(`Peserta ${info.nama_peserta} sudah berstatus LUNAS (pelunasan ganda ditolak).`);
        }

        const trxRes = await tx.query<{ transaction_id: number }>(
          `INSERT INTO transactions (
              category_id, detail_id, tipe, amount, tanggal, keterangan,
              status, created_by, approved_by, approved_at
           )
           VALUES ($1, NULL, 'INCOME', $2, $3::DATE, $4, 'APPROVED', $5, $5, NOW())
           RETURNING transaction_id::int`,
          [
            info.category_id,
            info.amount_per_member,
            tanggalLunas,
            `Pelunasan ${info.nama_iuran} - ${info.nama_peserta}`,
            user.user_id,
          ],
          "Catat transaksi INCOME APPROVED otomatis"
        );
        const trxId = trxRes.rows[0].transaction_id;

        await tx.query(
          `UPDATE iuran_shares
           SET status = 'LUNAS', transaction_id = $1
           WHERE iuran_id = $2 AND user_id = $3`,
          [trxId, iuranId, targetUserId],
          "Tautkan transaction_id & ubah tagihan jadi LUNAS"
        );

        const remRes = await tx.query<{ sisa: string }>(
          `SELECT COUNT(*)::text AS sisa
           FROM iuran_shares
           WHERE iuran_id = $1 AND status = 'BELUM'`,
          [iuranId],
          "Cek apakah masih ada peserta BELUM lunas"
        );

        let iuranStatus = "OPEN";
        if (Number(remRes.rows[0].sisa) === 0) {
          await tx.query(
            `UPDATE iuran SET status = 'SETTLED' WHERE iuran_id = $1`,
            [iuranId],
            "Semua peserta LUNAS -> ubah status iuran jadi SETTLED"
          );
          iuranStatus = "SETTLED";
        }

        return { transaction_id: trxId, iuran_status: iuranStatus };
      });

      return NextResponse.json(result);
    } catch (err) {
      const formatted = formatPgError(err);
      const status = formatted.code ? formatted.status : 400;
      return NextResponse.json(
        { error: formatted.message, constraint: formatted.constraint },
        { status }
      );
    }
  })(req);
}
