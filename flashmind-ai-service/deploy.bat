@echo off
echo ========================================
echo FlashMind AI Service - Hugging Face Deployment
echo ========================================
echo.

REM Check if we're in a git repository
if not exist ".git" (
    echo ERROR: This directory is not a git repository!
    echo.
    echo Please follow these steps:
    echo 1. Go to https://huggingface.co/spaces
    echo 2. Create a new Space named 'flashmind-ai-service' with Docker SDK
    echo 3. Clone it: git clone https://huggingface.co/spaces/satyendra13/flashmind-ai-service
    echo 4. Copy all files from this directory to the cloned repository
    echo 5. Run this script from the cloned repository
    echo.
    pause
    exit /b 1
)

echo Checking git status...
git status
echo.

echo Adding all changes...
git add .
echo.

echo Committing changes...
git commit -m "Fix quiz and flashcard endpoints - complete implementation"
echo.

echo Pushing to Hugging Face...
git push
echo.

echo ========================================
echo Deployment complete!
echo ========================================
echo.
echo Your Space will rebuild automatically.
echo Check the status at: https://huggingface.co/spaces/satyendra13/flashmind-ai-service
echo.
echo Build logs: https://huggingface.co/spaces/satyendra13/flashmind-ai-service/logs
echo.
pause
