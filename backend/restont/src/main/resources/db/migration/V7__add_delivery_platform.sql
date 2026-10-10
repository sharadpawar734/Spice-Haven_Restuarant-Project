ALTER TABLE orders ADD COLUMN delivery_address VARCHAR(500) NULL;

CREATE TABLE delivery_courier (
    courier_id BIGINT NOT NULL AUTO_INCREMENT,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    password_hash VARCHAR(100) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (courier_id),
    UNIQUE KEY uk_delivery_courier_email (email),
    INDEX idx_delivery_courier_available (is_active, is_available)
) ENGINE=InnoDB;

CREATE TABLE delivery_assignment (
    assignment_id BIGINT NOT NULL AUTO_INCREMENT,
    order_id BIGINT NOT NULL,
    courier_id BIGINT NULL,
    rejected_by_courier_id BIGINT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'ASSIGNED',
    assigned_at DATETIME(6) NULL,
    accepted_at DATETIME(6) NULL,
    rejected_at DATETIME(6) NULL,
    picked_up_at DATETIME(6) NULL,
    out_for_delivery_at DATETIME(6) NULL,
    delivered_at DATETIME(6) NULL,
    latitude DECIMAL(10,7) NULL,
    longitude DECIMAL(10,7) NULL,
    accuracy_meters DECIMAL(10,2) NULL,
    location_updated_at DATETIME(6) NULL,
    PRIMARY KEY (assignment_id),
    UNIQUE KEY uk_delivery_assignment_order (order_id),
    INDEX idx_delivery_courier_status (courier_id, status),
    INDEX idx_delivery_status_assigned (status, assigned_at),
    CONSTRAINT fk_delivery_assignment_order FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE CASCADE,
    CONSTRAINT fk_delivery_assignment_courier FOREIGN KEY (courier_id) REFERENCES delivery_courier(courier_id) ON DELETE SET NULL,
    CONSTRAINT fk_delivery_rejected_by_courier FOREIGN KEY (rejected_by_courier_id) REFERENCES delivery_courier(courier_id) ON DELETE SET NULL
) ENGINE=InnoDB;
