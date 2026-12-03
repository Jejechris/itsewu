interface PgErrorLike {
  code?: string;
  constraint?: string;
  detail?: string;
  message?: string;
}

export function formatPgError(err: unknown): {
  status: number;
  message: string;
  constraint?: string;
  code?: string;
} {
  const e = err as PgErrorLike;
  const code = e?.code;
  const constraint = e?.constraint;

  if (code === "23505") {
    if (constraint === "uq_users_email_lower") {
      return {
        status: 409,
        code,
        constraint,
        message: `Email sudah terdaftar (ditolak constraint ${constraint}).`,
      };
    }
    if (constraint === "uq_categories_ws_nama") {
      return {
        status: 409,
        code,
        constraint,
        message: `Nama kategori sudah ada di workspace ini (constraint ${constraint}).`,
      };
    }
    if (constraint === "uq_details_cat_nama") {
      return {
        status: 409,
        code,
        constraint,
        message: `Nama rincian sudah ada di kategori ini (constraint ${constraint}).`,
      };
    }
    if (constraint === "uq_budgets_cat_period") {
      return {
        status: 409,
        code,
        constraint,
        message: `Anggaran dengan periode persis sama sudah ada (constraint ${constraint}).`,
      };
    }
    if (constraint === "uq_goals_ws_nama") {
      return {
        status: 409,
        code,
        constraint,
        message: `Nama goal sudah digunakan di workspace ini (constraint ${constraint}).`,
      };
    }
    return {
      status: 409,
      code,
      constraint,
      message: `Data duplikat ditolak oleh PostgreSQL (${constraint || "UNIQUE"}).`,
    };
  }

  if (code === "23503") {
    if (constraint === "fk_transactions_category_detail") {
      return {
        status: 400,
        code,
        constraint,
        message: `Rincian tidak cocok dengan kategori yang dipilih (Composite FK ${constraint}).`,
      };
    }
    return {
      status: 409,
      code,
      constraint,
      message: `Operasi ditolak ON DELETE RESTRICT (${constraint || "FOREIGN KEY"}): data ini masih dirujuk oleh tabel lain. Gunakan nonaktifkan (soft delete) sebagai gantinya.`,
    };
  }

  if (code === "23514") {
    return {
      status: 400,
      code,
      constraint,
      message: `Input melanggar aturan CHECK constraint PostgreSQL (${constraint || "CHECK"}).`,
    };
  }

  if (code === "23502") {
    return {
      status: 400,
      code,
      message: "Kolom wajib (NOT NULL) belum diisi.",
    };
  }

  return {
    status: 500,
    code,
    constraint,
    message: e?.message || "Terjadi kesalahan pada server basis data.",
  };
}
