# Fobbage API Test Suite

This Bruno collection contains comprehensive tests for the Fobbage quiz game API.

## Test Sequence

The tests are designed to run in sequence (numbered seq 1-23) and build upon each other:

### 1. Authentication (seq 1-2)
- `auth-login.bru` - Login and get auth token
- `user-info.bru` - Get user information

### 2. Quiz Management (seq 3-7)
- `quizzes-list.bru` - List all quizzes
- `quizzes- POST.bru` - Create a new quiz (stores quiz_id)
- `quizzes-detail.bru` - Get quiz details
- `questions-create.bru` - Create a question (stores question_id)
- `questions-list.bru` - List all questions

### 3. Session Management (seq 8-10)
- `sessions-create.bru` - Create a game session (stores session_id)
- `sessions-join.bru` - Join the session
- `sessions-new-round.bru` - Start a new round (stores fobbit_id)

### 4. Gameplay Flow (seq 11-16)
- `bluffs-create.bru` - Submit a bluff answer
- `fobbits-generate-answers.bru` - Generate answer choices (stores answer_id)
- `guesses-create.bru` - Submit a guess
- `like-answers-create.bru` - Like an answer
- `fobbits-finish.bru` - Finish the question
- `sessions-scoreboard.bru` - View scores

### 5. Additional Endpoints (seq 17-23)
- `sessions-next-question.bru` - Advance to next question
- `error-unauthorized.bru` - Test unauthorized access
- `error-invalid-quiz.bru` - Test validation errors
- `sessions-list.bru` - List sessions
- `answers-list.bru` - List answers
- `fobbits-detail.bru` - Get fobbit details
- `fobbits-reset.bru` - Reset a fobbit

## Environment Variables

The tests use the following environment variables (stored in `environments/test.bru`):

- `hostname` - API base URL (default: http://localhost:8000/api/)
- `quiz_id` - Set by quiz creation test
- `question_id` - Set by question creation test
- `session_id` - Set by session creation test
- `fobbit_id` - Set by new round test
- `answer_id` - Set by generate answers test

## Prerequisites

1. Django backend server running on localhost:8000
2. A test user account with username "testuser" and password "testpass123"
3. Database with proper migrations applied

## Running the Tests

1. Make sure your backend server is running
2. Run the tests in sequence order (seq 1-23)
3. Each test builds on the previous ones, so running them out of order may cause failures

## Notes

- Tests create real data in the database
- Consider running against a test database
- Some tests may fail if previous tests in the sequence failed
- Error tests (seq 18-19) are designed to fail with specific error codes