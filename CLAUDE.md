# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a low-code platform (LoCode) under development by Centit, designed to provide AI-integrated capabilities for business application development. The project aims to refactor existing low-code platform architecture with modern technologies and AI integration.

## Technology Stack

- **Java 17** - Spring Boot 3.4.9 application
- **Spring Framework**: Web, JDBC, AOP, Data Redis
- **Database**: MySQL 8.0.33 with Druid connection pool
- **Session Management**: Redis-based session storage
- **Documentation**: SpringDoc OpenAPI (Swagger)
- **Payment Integration**: Alipay SDK, WeChat Pay
- **Build Tool**: Maven

## Common Development Commands

### Build and Run
```bash
# Build the project
mvn clean compile

# Run the application
mvn spring-boot:run

# Build JAR package
mvn clean package

# Run specific module
cd locode-background-apis && mvn spring-boot:run
```

### Testing
```bash
# Run all tests
mvn test

# Run tests for specific module
cd locode-background-apis && mvn test
```

## Project Structure

```
locode-platform/
├── locode-background-apis/     # Main Spring Boot application
│   ├── src/main/java/net/locode/platform/
│   │   ├── application/        # Application management
│   │   ├── config/            # Spring Boot configuration
│   │   ├── framework/         # Core framework components
│   │   │   ├── certification/ # Authentication & authorization
│   │   │   ├── common/        # Common utilities
│   │   │   ├── controller/    # Base controllers
│   │   │   ├── dictionary/    # Data dictionary
│   │   │   ├── logbook/       # Logging system
│   │   │   ├── session/       # Session management
│   │   │   └── userunitengine/ # User/organization engine
│   │   ├── resource/          # Resource management
│   │   └── runtime/           # Runtime execution
│   └── src/main/resources/
│       ├── application.yaml   # Main configuration
│       ├── i18n/             # Internationalization
│       └── log4j2.xml        # Logging configuration
├── document/                  # Documentation
│   ├── platform/             # Platform API docs
│   ├── system/               # System documentation
│   └── dde/                  # Legacy component specs
└── pom.xml                   # Parent Maven configuration
```

## Architecture Overview

### Core Modules

1. **Framework Layer** (`net.locode.platform.framework`)
   - **Certification**: Handles user authentication and authorization
   - **Session**: Redis-based session management with user context
   - **UserUnitEngine**: Organization and user relationship management
   - **Dictionary**: System data dictionary and metadata

2. **Application Layer** (`net.locode.platform.application`)
   - Application lifecycle management
   - User application setup and configuration

3. **Resource Layer** (`net.locode.platform.resource`)
   - Resource definition and management
   - Metadata handling

4. **Runtime Layer** (`net.locode.platform.runtime`)
   - Dynamic execution engine
   - Business logic runtime

### Key Design Principles

- **Multi-tenant Architecture**: Support for tenant isolation
- **Session Management**: Redis-based distributed session storage
- **AI Integration**: Built-in AI service integration for automated operations
- **Modular Design**: Clear separation between framework, application, and business layers
- **Internationalization**: Built-in i18n support

## Configuration

### Database Configuration
- Uses MySQL with Druid connection pool
- Connection details in `application.yaml`
- Support for encrypted passwords using `cipher:` prefix

### Redis Configuration
- Used for session storage and caching
- Configuration in `application.yaml` under `framework.redis`

### AI Service Integration
- AI service endpoint configured in `application.yaml`
- Used for automated business operations and agent capabilities

## Development Guidelines

### Adding New Features
1. Follow the existing package structure under `net.locode.platform`
2. Use the framework layer for core functionality
3. Implement business logic in appropriate domain packages
4. Add configuration to `application.yaml` if needed

### Session Management
- Session data structure is documented in `document/platform/sessionData.md`
- Contains user info, login info, tenant context, and application context
- Use Redis for distributed session storage

### API Development
- Follow REST conventions
- Use SpringDoc for API documentation
- Implement proper error handling and validation
- Refer to `document/platform/PlatformApis.md` for API structure

## Important Files

- `locode-background-apis/src/main/java/net/locode/platform/config/IdePlatformApplication.java` - Main application entry point
- `locode-background-apis/src/main/resources/application.yaml` - Core configuration
- `document/platform/` - Platform API and session documentation
- `pom.xml` - Maven parent configuration with dependency versions