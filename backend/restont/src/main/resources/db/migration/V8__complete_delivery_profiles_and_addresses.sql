ALTER TABLE delivery_courier
    ADD COLUMN profile_photo_url VARCHAR(500) NULL,
    ADD COLUMN vehicle_type VARCHAR(50) NULL,
    ADD COLUMN vehicle_number VARCHAR(30) NULL;

ALTER TABLE orders
    ADD COLUMN delivery_latitude DECIMAL(10,7) NULL,
    ADD COLUMN delivery_longitude DECIMAL(10,7) NULL;
