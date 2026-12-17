CREATE TABLE notes (
    id CHAR(36) NOT NULL PRIMARY KEY,
    user_id CHAR(36) NOT NULL,
    discipline_id CHAR(36) NULL,
    title VARCHAR(200) NOT NULL,
    content_json MEDIUMTEXT NOT NULL,
    tags TEXT NULL,
    pinned BOOLEAN NOT NULL DEFAULT FALSE,
    archived BOOLEAN NOT NULL DEFAULT FALSE,
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMP(6) NOT NULL,
    updated_at TIMESTAMP(6) NOT NULL,
    CONSTRAINT fk_notes_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_notes_discipline FOREIGN KEY (discipline_id) REFERENCES disciplines(id) ON DELETE SET NULL,
    INDEX idx_notes_user_updated (user_id, updated_at),
    INDEX idx_notes_user_discipline (user_id, discipline_id)
);
