DROP VIEW  IF EXISTS v_iuran_belum_lunas;
DROP VIEW  IF EXISTS v_status_budget;
DROP VIEW  IF EXISTS v_cashflow_workspace;

DROP TABLE IF EXISTS iuran_shares       CASCADE;
DROP TABLE IF EXISTS iuran              CASCADE;
DROP TABLE IF EXISTS goal_contributions CASCADE;
DROP TABLE IF EXISTS financial_goals    CASCADE;
DROP TABLE IF EXISTS budgets            CASCADE;
DROP TABLE IF EXISTS transactions       CASCADE;
DROP TABLE IF EXISTS details            CASCADE;
DROP TABLE IF EXISTS categories         CASCADE;
DROP TABLE IF EXISTS workspace_members  CASCADE;
DROP TABLE IF EXISTS workspaces         CASCADE;
DROP TABLE IF EXISTS users              CASCADE;

CREATE TABLE users (
    user_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nama          VARCHAR(100) NOT NULL,
    email         VARCHAR(150) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX uq_users_email_lower
    ON users (LOWER(email));

CREATE TABLE workspaces (
    workspace_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nama         VARCHAR(100) NOT NULL,
    tipe         VARCHAR(15)  NOT NULL,
    mode_anggota VARCHAR(10)  NULL,
    iuran_aktif  BOOLEAN      NOT NULL DEFAULT FALSE,
    created_by   BIGINT       NOT NULL,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_workspaces_created_by
        FOREIGN KEY (created_by) REFERENCES users (user_id) ON DELETE RESTRICT,

    CONSTRAINT chk_workspaces_tipe
        CHECK (tipe IN ('PERSONAL', 'ORGANISASI')),

    CONSTRAINT chk_workspaces_mode_anggota
        CHECK (
            (tipe = 'ORGANISASI' AND mode_anggota IS NOT NULL AND mode_anggota IN ('LIHAT', 'AJUKAN'))
            OR (tipe = 'PERSONAL' AND mode_anggota IS NULL)
        ),

    CONSTRAINT chk_workspaces_iuran_aktif
        CHECK (
            tipe = 'ORGANISASI'
            OR (tipe = 'PERSONAL' AND iuran_aktif = FALSE)
        )
);

CREATE UNIQUE INDEX uq_workspaces_one_personal_per_user
    ON workspaces (created_by)
    WHERE tipe = 'PERSONAL';

CREATE TABLE workspace_members (
    workspace_id BIGINT      NOT NULL,
    user_id      BIGINT      NOT NULL,
    role         VARCHAR(10) NOT NULL,
    joined_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT pk_workspace_members
        PRIMARY KEY (workspace_id, user_id),

    CONSTRAINT fk_workspace_members_workspace_id
        FOREIGN KEY (workspace_id) REFERENCES workspaces (workspace_id) ON DELETE RESTRICT,

    CONSTRAINT fk_workspace_members_user_id
        FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE RESTRICT,

    CONSTRAINT chk_wm_role
        CHECK (role IN ('ADMIN', 'MEMBER'))
);

CREATE TABLE categories (
    category_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    workspace_id BIGINT       NOT NULL,
    nama         VARCHAR(100) NOT NULL,
    tipe         VARCHAR(10)  NOT NULL,
    perilaku     VARCHAR(12)  NOT NULL DEFAULT 'PENGELUARAN',
    jenis        VARCHAR(50)  NULL,
    aktif        BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_categories_workspace_id
        FOREIGN KEY (workspace_id) REFERENCES workspaces (workspace_id) ON DELETE RESTRICT,

    CONSTRAINT uq_categories_ws_nama
        UNIQUE (workspace_id, nama),

    CONSTRAINT chk_categories_tipe
        CHECK (tipe IN ('INCOME', 'EXPENSE')),

    CONSTRAINT chk_categories_perilaku
        CHECK (perilaku IN ('PENGELUARAN', 'SIMPANAN')),

    CONSTRAINT chk_categories_simpanan_only_expense
        CHECK (perilaku <> 'SIMPANAN' OR tipe = 'EXPENSE')
);

CREATE TABLE details (
    detail_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    category_id BIGINT       NOT NULL,
    nama        VARCHAR(100) NOT NULL,
    aktif       BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_details_category_id
        FOREIGN KEY (category_id) REFERENCES categories (category_id) ON DELETE RESTRICT,

    CONSTRAINT uq_details_cat_nama
        UNIQUE (category_id, nama),

    CONSTRAINT uq_details_cat_id
        UNIQUE (category_id, detail_id)
);

CREATE TABLE transactions (
    transaction_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    category_id    BIGINT         NOT NULL,
    detail_id      BIGINT         NULL,
    tipe           VARCHAR(10)    NOT NULL,
    amount         NUMERIC(15, 2) NOT NULL,
    tanggal        DATE           NOT NULL,
    keterangan     VARCHAR(255)   NULL,
    status         VARCHAR(10)    NOT NULL,
    created_by     BIGINT         NOT NULL,
    created_at     TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    approved_by    BIGINT         NULL,
    approved_at    TIMESTAMPTZ    NULL,
    voided_by      BIGINT         NULL,
    voided_at      TIMESTAMPTZ    NULL,

    CONSTRAINT fk_transactions_category_id
        FOREIGN KEY (category_id) REFERENCES categories (category_id) ON DELETE RESTRICT,

    CONSTRAINT fk_transactions_category_detail
        FOREIGN KEY (category_id, detail_id) REFERENCES details (category_id, detail_id) ON DELETE RESTRICT,

    CONSTRAINT fk_transactions_created_by
        FOREIGN KEY (created_by) REFERENCES users (user_id) ON DELETE RESTRICT,

    CONSTRAINT fk_transactions_approved_by
        FOREIGN KEY (approved_by) REFERENCES users (user_id) ON DELETE RESTRICT,

    CONSTRAINT fk_transactions_voided_by
        FOREIGN KEY (voided_by) REFERENCES users (user_id) ON DELETE RESTRICT,

    CONSTRAINT chk_transactions_tipe
        CHECK (tipe IN ('INCOME', 'EXPENSE', 'SETORAN')),

    CONSTRAINT chk_transactions_amount_pos
        CHECK (amount > 0),

    CONSTRAINT chk_transactions_status
        CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'VOID')),

    CONSTRAINT chk_transactions_approval_audit
        CHECK (
            (status = 'PENDING' AND approved_by IS NULL AND approved_at IS NULL)
            OR (status IN ('APPROVED', 'REJECTED', 'VOID') AND approved_by IS NOT NULL AND approved_at IS NOT NULL)
        ),

    CONSTRAINT chk_transactions_void_audit
        CHECK (
            (status = 'VOID' AND voided_by IS NOT NULL AND voided_at IS NOT NULL)
            OR (status <> 'VOID' AND voided_by IS NULL AND voided_at IS NULL)
        )
);

CREATE TABLE budgets (
    budget_id    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    category_id  BIGINT         NOT NULL,
    nama         VARCHAR(100)   NULL,
    tgl_mulai    DATE           NOT NULL,
    tgl_selesai  DATE           NOT NULL,
    limit_amount NUMERIC(15, 2) NOT NULL,
    created_by   BIGINT         NOT NULL,
    created_at   TIMESTAMPTZ    NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_budgets_category_id
        FOREIGN KEY (category_id) REFERENCES categories (category_id) ON DELETE RESTRICT,

    CONSTRAINT fk_budgets_created_by
        FOREIGN KEY (created_by) REFERENCES users (user_id) ON DELETE RESTRICT,

    CONSTRAINT chk_budgets_date_range
        CHECK (tgl_selesai >= tgl_mulai),

    CONSTRAINT chk_budgets_limit_pos
        CHECK (limit_amount > 0),

    CONSTRAINT uq_budgets_cat_period
        UNIQUE (category_id, tgl_mulai, tgl_selesai)
);

CREATE TABLE financial_goals (
    goal_id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    workspace_id  BIGINT         NOT NULL,
    nama          VARCHAR(100)   NOT NULL,
    target_amount NUMERIC(15, 2) NOT NULL,
    target_date   DATE           NULL,
    status        VARCHAR(10)    NOT NULL DEFAULT 'ACTIVE',
    created_at    TIMESTAMPTZ    NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_financial_goals_workspace_id
        FOREIGN KEY (workspace_id) REFERENCES workspaces (workspace_id) ON DELETE RESTRICT,

    CONSTRAINT uq_goals_ws_nama
        UNIQUE (workspace_id, nama),

    CONSTRAINT chk_goals_target_pos
        CHECK (target_amount > 0),

    CONSTRAINT chk_goals_status
        CHECK (status IN ('ACTIVE', 'COMPLETED'))
);

CREATE TABLE goal_contributions (
    contribution_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    goal_id         BIGINT         NOT NULL,
    amount          NUMERIC(15, 2) NOT NULL,
    tanggal         DATE           NOT NULL,
    keterangan      VARCHAR(255)   NULL,
    created_at      TIMESTAMPTZ    NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_goal_contributions_goal_id
        FOREIGN KEY (goal_id) REFERENCES financial_goals (goal_id) ON DELETE RESTRICT,

    CONSTRAINT chk_gc_amount_pos
        CHECK (amount > 0)
);

CREATE TABLE iuran (
    iuran_id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    category_id       BIGINT         NOT NULL,
    nama              VARCHAR(100)   NOT NULL,
    amount_per_member NUMERIC(15, 2) NOT NULL,
    tenggat           DATE           NOT NULL,
    status            VARCHAR(10)    NOT NULL DEFAULT 'OPEN',
    created_by        BIGINT         NOT NULL,
    created_at        TIMESTAMPTZ    NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_iuran_category_id
        FOREIGN KEY (category_id) REFERENCES categories (category_id) ON DELETE RESTRICT,

    CONSTRAINT fk_iuran_created_by
        FOREIGN KEY (created_by) REFERENCES users (user_id) ON DELETE RESTRICT,

    CONSTRAINT chk_iuran_amount_pos
        CHECK (amount_per_member > 0),

    CONSTRAINT chk_iuran_status
        CHECK (status IN ('OPEN', 'SETTLED', 'CANCELLED'))
);

CREATE TABLE iuran_shares (
    iuran_id       BIGINT      NOT NULL,
    user_id        BIGINT      NOT NULL,
    status         VARCHAR(10) NOT NULL DEFAULT 'BELUM',
    transaction_id BIGINT      NULL,

    CONSTRAINT pk_iuran_shares
        PRIMARY KEY (iuran_id, user_id),

    CONSTRAINT fk_iuran_shares_iuran_id
        FOREIGN KEY (iuran_id) REFERENCES iuran (iuran_id) ON DELETE RESTRICT,

    CONSTRAINT fk_iuran_shares_user_id
        FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE RESTRICT,

    CONSTRAINT fk_iuran_shares_transaction_id
        FOREIGN KEY (transaction_id) REFERENCES transactions (transaction_id) ON DELETE RESTRICT,

    CONSTRAINT uq_is_transaction_id
        UNIQUE (transaction_id),

    CONSTRAINT chk_is_status
        CHECK (status IN ('BELUM', 'LUNAS')),

    CONSTRAINT chk_is_lunas_fields
        CHECK (
            (status = 'BELUM' AND transaction_id IS NULL)
            OR (status = 'LUNAS' AND transaction_id IS NOT NULL)
        )
);

CREATE INDEX idx_wm_user_id                 ON workspace_members (user_id);
CREATE INDEX idx_transactions_cat_tgl_stat  ON transactions (category_id, tanggal, status);
CREATE INDEX idx_transactions_detail_id     ON transactions (detail_id) WHERE detail_id IS NOT NULL;
CREATE INDEX idx_transactions_created_by    ON transactions (created_by);
CREATE INDEX idx_transactions_approved_by   ON transactions (approved_by) WHERE approved_by IS NOT NULL;
CREATE INDEX idx_transactions_voided_by     ON transactions (voided_by) WHERE voided_by IS NOT NULL;
CREATE INDEX idx_gc_goal_tanggal            ON goal_contributions (goal_id, tanggal);
CREATE INDEX idx_iuran_category_id          ON iuran (category_id);
CREATE INDEX idx_is_user_status             ON iuran_shares (user_id, status);
