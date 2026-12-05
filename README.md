# InnerVoice - AI Emotional Wellness Platform

> Reflect. Understand. Grow.

## Overview

InnerVoice is a full-stack AI-assisted emotional wellness
platform designed to encourage self-reflection, emotional
awareness and healthy daily routines.

The application combines personal wellness tracking,
interactive dashboards and AI-assisted reflections in
a single platform.

## Key Features

- User registration and email OTP verification
- JWT-based authentication
- Mood tracking and mood analytics
- Personal journal with editing and history
- Voice journaling
- AI-powered journal reflections
- AI wellness chatbot
- Personalized recommendations
- Daily wellness planning
- Goal and habit management
- Sleep tracking
- Mental wellness assessments
- Focus sessions and meditation
- Achievements and progress tracking
- Notifications and reminders
- Multilingual interface
- Light and dark themes
- Emergency support resources
- Role-based administration

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, JavaScript |
| Visualization | Chart.js |
| Backend | Node.js, Express.js |
| Database | MySQL |
| Authentication | JWT, bcrypt |
| Email Verification | Nodemailer |
| AI Integration | Gemini / OpenAI |
| Version Control | Git |

## System Architecture

    User Interface
          |
          v
    Express REST API
          |
          +-- Authentication Middleware
          +-- Input Validation
          +-- Wellness Services
          +-- AI Provider Integration
          |
          v
    MySQL Database

## Project Structure

    InnerVoice/
    |-- index.html
    |-- script.js
    |-- style.css
    |-- assets/
    |-- README.md
    |-- DEPLOYMENT.md
    |-- INNERVOICE/
        |-- backend/
            |-- server.js
            |-- db.js
            |-- routes/
            |-- services/
            |-- middleware/
            |-- package.json
            |-- package-lock.json
            |-- .env.example

## Local Installation

Prerequisites:

- Node.js 24
- npm
- MySQL Server
- Git

Open the backend directory:

    cd INNERVOICE/backend

Install dependencies:

    npm ci

Create a local .env file using .env.example as a reference.
Configure your own database, JWT and email credentials.

Initialize a compatible MySQL database using the project's
reviewed schema and migrations.

Start the application:

    npm start

Open http://localhost:5000 in your browser.

## Security and Privacy

Implemented safeguards include:

- Password hashing with bcrypt
- JWT authentication
- Email OTP verification
- Role-based authorization
- Request rate limiting
- Helmet middleware
- Input validation
- AI processing consent controls
- Reduced persistent browser storage
- API cache protection
- Environment variable protection

Never commit credentials, API keys, private database
backups or real user wellness records.

## Performance

- Concurrent duplicate API request reduction
- Local Chart.js assets
- Responsive interface
- Static asset compression configuration

Live compression verification remains pending.

## Testing Status

| Audit | Latest Recorded Result |
|---|---|
| Backend automated tests | 128 historical passes |
| Frontend helper tests | 10 passed |
| API request optimization | 8/8 passed |
| Basic production security audit | 25 passed, 1 warning |
| npm production dependency audit | 0 known vulnerabilities |
| Gitignore protection tests | 19/19 passed |
| Functional testing | Developer verified |

These results represent development checks and do not
constitute an independent security certification.

## Current Status

The application is functional in local development.

Remaining work includes complete cross-account isolation
testing, production database configuration, live compression
verification and cloud deployment testing.

## Future Enhancements

- Stronger session management
- Expanded automated testing
- Improved accessibility
- Database query optimization
- Enhanced privacy and data retention controls

## Important Disclaimer

InnerVoice is an educational wellness software project.
It is not a medical device, diagnostic system, therapist
or substitute for professional mental health care.

AI-generated responses may be inaccurate and should not
be relied upon for medical or emergency decisions.
