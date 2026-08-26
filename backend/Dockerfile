FROM maven:3.9.11-eclipse-temurin-17 AS build
WORKDIR /workspace
COPY pom.xml .
RUN mvn -B dependency:go-offline
COPY src src
RUN mvn -B -Dmaven.test.skip=true package
FROM eclipse-temurin:17-jre
RUN useradd --system --uid 10001 banking
WORKDIR /app
COPY --from=build /workspace/target/banking-platform-1.0.0.jar app.jar
USER banking
EXPOSE 8080
ENTRYPOINT ["java","-jar","/app/app.jar"]

