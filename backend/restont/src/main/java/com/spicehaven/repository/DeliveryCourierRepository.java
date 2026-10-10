package com.spicehaven.repository;

import com.spicehaven.entity.DeliveryCourier;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.Query;
import java.util.List;
import java.util.Optional;

public interface DeliveryCourierRepository extends JpaRepository<DeliveryCourier, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from DeliveryCourier c where c.courierId = :id")
    Optional<DeliveryCourier> findByIdForUpdate(@Param("id") Long id);

    Optional<DeliveryCourier> findByEmail(String email);
    Optional<DeliveryCourier> findByEmailIgnoreCase(String email);
    List<DeliveryCourier> findAllByOrderByCreatedAtDesc();
    List<DeliveryCourier> findByActiveTrueAndAvailableTrueOrderByFullNameAsc();
}
