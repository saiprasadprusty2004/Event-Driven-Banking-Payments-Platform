package com.portfolio.banking;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker=true)
@ActiveProfiles("test")
@SpringBootTest(properties={"spring.kafka.listener.auto-startup=false","app.demo-data=false"})
class DatabaseMigrationTest {
    @Container static final PostgreSQLContainer<?> POSTGRES=new PostgreSQLContainer<>("postgres:17.6-alpine");
    @DynamicPropertySource static void database(DynamicPropertyRegistry properties){
        properties.add("spring.datasource.url",POSTGRES::getJdbcUrl);properties.add("spring.datasource.username",POSTGRES::getUsername);properties.add("spring.datasource.password",POSTGRES::getPassword);
    }
    @Test void contextStartsWithValidatedFlywaySchema(){}
}
