FROM hub.centit.com/library/openjdk:17.0.2
COPY target/locode-background-apis-1.0-SNAPSHOT.jar /locode.jar
EXPOSE 8080
ENTRYPOINT ["java","-jar","/locode.jar"]
