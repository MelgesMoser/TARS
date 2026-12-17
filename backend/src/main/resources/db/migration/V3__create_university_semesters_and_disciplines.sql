CREATE TABLE semesters (
    id CHAR(36) NOT NULL PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    name VARCHAR(100) NOT NULL,
    starts_on DATE NOT NULL,
    ends_on DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    created_at TIMESTAMP(6) NOT NULL,
    CONSTRAINT fk_semesters_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_semesters_user (user_id)
);

CREATE TABLE disciplines (
    id CHAR(36) NOT NULL PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    semester_id CHAR(36) NOT NULL,
    name VARCHAR(140) NOT NULL,
    professor VARCHAR(140) NULL,
    workload_hours INT NULL,
    color VARCHAR(24) NOT NULL,
    location VARCHAR(120) NULL,
    description TEXT NULL,
    objectives TEXT NULL,
    archived BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP(6) NOT NULL,
    updated_at TIMESTAMP(6) NOT NULL,
    CONSTRAINT fk_disciplines_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_disciplines_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE RESTRICT,
    INDEX idx_disciplines_user_semester (user_id, semester_id),
    INDEX idx_disciplines_user_archived (user_id, archived)
);
