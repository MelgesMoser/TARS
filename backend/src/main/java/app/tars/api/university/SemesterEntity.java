package app.tars.api.university;

import app.tars.api.security.UserEntity;
import jakarta.persistence.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.UuidGenerator;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "semesters", indexes = @Index(name = "idx_semesters_user", columnList = "user_id"))
public class SemesterEntity {
    @Id @UuidGenerator @JdbcTypeCode(SqlTypes.CHAR)
    @Column(length = 36, nullable = false, updatable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, columnDefinition = "CHAR(36)")
    @JdbcTypeCode(SqlTypes.CHAR)
    private UserEntity user;

    @Column(nullable = false, length = 100) private String name;
    @Column(name = "starts_on", nullable = false) private LocalDate startsOn;
    @Column(name = "ends_on", nullable = false) private LocalDate endsOn;
    @Column(nullable = false, length = 20) private String status;
    @Column(name = "created_at", nullable = false, updatable = false) private Instant createdAt;

    protected SemesterEntity() { }
    public SemesterEntity(UserEntity user, String name, LocalDate startsOn, LocalDate endsOn) {
        this.user = user; this.name = name.trim(); this.startsOn = startsOn; this.endsOn = endsOn; this.status = "ACTIVE";
    }
    @PrePersist void beforeInsert() { createdAt = Instant.now(); }
    public UUID getId() { return id; }
    public String getName() { return name; }
    public LocalDate getStartsOn() { return startsOn; }
    public LocalDate getEndsOn() { return endsOn; }
    public String getStatus() { return status; }
    public void update(String name, LocalDate startsOn, LocalDate endsOn) {
        this.name = name.trim(); this.startsOn = startsOn; this.endsOn = endsOn;
    }
    public void archive() { status = "ARCHIVED"; }
    public void restore() { status = "ACTIVE"; }
}
