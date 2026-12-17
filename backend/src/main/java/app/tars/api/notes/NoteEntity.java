package app.tars.api.notes;

import app.tars.api.security.UserEntity;
import app.tars.api.university.DisciplineEntity;
import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.UuidGenerator;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "notes", indexes = {
        @Index(name = "idx_notes_user_updated", columnList = "user_id, updated_at"),
        @Index(name = "idx_notes_user_discipline", columnList = "user_id, discipline_id")
})
public class NoteEntity {
    @Id @UuidGenerator @JdbcTypeCode(SqlTypes.CHAR)
    @Column(length = 36, nullable = false, updatable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, columnDefinition = "CHAR(36)")
    @JdbcTypeCode(SqlTypes.CHAR)
    private UserEntity user;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "discipline_id", columnDefinition = "CHAR(36)")
    @JdbcTypeCode(SqlTypes.CHAR)
    private DisciplineEntity discipline;

    @Column(nullable = false, length = 200) private String title;
    @Column(name = "content_json", nullable = false, columnDefinition = "MEDIUMTEXT") private String contentJson;
    @Column(columnDefinition = "TEXT") private String tags;
    @Column(nullable = false) private boolean pinned;
    @Column(nullable = false) private boolean archived;
    @Version @Column(nullable = false) private long version;
    @Column(name = "created_at", nullable = false, updatable = false) private Instant createdAt;
    @Column(name = "updated_at", nullable = false) private Instant updatedAt;

    protected NoteEntity() { }
    public NoteEntity(UserEntity user, DisciplineEntity discipline, String title, String contentJson, String tags) {
        this.user = user; this.discipline = discipline; this.title = title.trim(); this.contentJson = contentJson; this.tags = tags;
    }
    @PrePersist void beforeInsert() { Instant now = Instant.now(); createdAt = now; updatedAt = now; }
    @PreUpdate void beforeUpdate() { updatedAt = Instant.now(); }
    public void update(DisciplineEntity discipline, String title, String contentJson, String tags) {
        this.discipline = discipline; this.title = title.trim(); this.contentJson = contentJson; this.tags = tags;
    }
    public void setPinned(boolean pinned) { this.pinned = pinned; }
    public void setArchived(boolean archived) { this.archived = archived; }
    public UUID getId() { return id; }
    public UUID getDisciplineId() { return discipline == null ? null : discipline.getId(); }
    public String getTitle() { return title; }
    public String getContentJson() { return contentJson; }
    public String getTags() { return tags; }
    public boolean isPinned() { return pinned; }
    public boolean isArchived() { return archived; }
    public long getVersion() { return version; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
