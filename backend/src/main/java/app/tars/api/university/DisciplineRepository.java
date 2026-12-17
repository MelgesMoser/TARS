package app.tars.api.university;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DisciplineRepository extends JpaRepository<DisciplineEntity, UUID> {
    List<DisciplineEntity> findAllByUser_IdOrderByNameAsc(UUID userId);
    List<DisciplineEntity> findAllByUser_IdAndSemester_IdOrderByNameAsc(UUID userId, UUID semesterId);
    Optional<DisciplineEntity> findByIdAndUser_Id(UUID id, UUID userId);
}
