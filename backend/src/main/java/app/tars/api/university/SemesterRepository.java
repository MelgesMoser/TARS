package app.tars.api.university;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SemesterRepository extends JpaRepository<SemesterEntity, UUID> {
    List<SemesterEntity> findAllByUser_IdOrderByStartsOnDesc(UUID userId);
    Optional<SemesterEntity> findByIdAndUser_Id(UUID id, UUID userId);
}
