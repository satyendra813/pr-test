---
title: FlashMind AI Service
emoji: 🧠
colorFrom: blue
colorTo: purple
sdk: docker
app_file: app.py
pinned: false
license: apache-2.0
---

# FlashMind AI Service - Hugging Face Edition

A custom AI service for FlashMind using open-source Hugging Face models, designed to be hosted on Hugging Face Spaces.

## Features

- **Quiz Generation**: Generate multiple-choice, true/false, and fill-in-the-blank questions
- **Flashcard Creation**: Create educational flashcards with customizable difficulty
- **Image-to-Text**: Extract and structure notes from handwritten images
- **Translation**: Translate content between English and Hindi

## Models Used

- **Text Generation**: `mistralai/Mistral-7B-Instruct-v0.2` (for quiz/flashcard generation)
- **Image-to-Text**: `Salesforce/blip-image-captioning-large` (for image processing)
- **Translation**: `Helsinki-NLP/opus-mt-en-hi` and `Helsinki-NLP/opus-mt-hi-en` (for English-Hindi translation)

## Deployment to Hugging Face Spaces

### Option 1: Using Hugging Face Web Interface

1. Go to [Hugging Face Spaces](https://huggingface.co/spaces)
2. Click "Create new Space"
3. Choose:
   - **Space name**: `flashmind-ai-service` (or your preferred name)
   - **License**: Apache 2.0
   - **Space SDK**: Docker
   - **Space hardware**: CPU basic (free) or GPU for better performance
4. Clone the repository or upload files:
   ```bash
   git clone https://huggingface.co/spaces/YOUR_USERNAME/flashmind-ai-service
   cd flashmind-ai-service
   ```
5. Copy all files from this directory to the cloned repository
6. Commit and push:
   ```bash
   git add .
   git commit -m "Initial commit"
   git push
   ```

### Option 2: Using Hugging Face CLI

```bash
# Install Hugging Face CLI
pip install huggingface_hub

# Login to Hugging Face
huggingface-cli login

# Create and push to Space
cd huggingface-service
git init
git remote add space https://huggingface.co/spaces/YOUR_USERNAME/flashmind-ai-service
git add .
git commit -m "Initial commit"
git push --force space main
```

## Environment Variables

You can configure the following environment variables in your Hugging Face Space settings:

- `TEXT_MODEL`: Text generation model (default: `mistralai/Mistral-7B-Instruct-v0.2`)
- `IMAGE_MODEL`: Image-to-text model (default: `Salesforce/blip-image-captioning-large`)
- `TRANS_EN_HI`: English to Hindi translation model (default: `Helsinki-NLP/opus-mt-en-hi`)
- `TRANS_HI_EN`: Hindi to English translation model (default: `Helsinki-NLP/opus-mt-hi-en`)
- `PORT`: Server port (default: 7860)

## API Endpoints

### 1. Health Check
```
GET /
```

### 2. Generate Quiz
```
POST /generate-quiz
Content-Type: application/json

{
  "content": "Python is a programming language...",
  "numberOfQuestions": 5,
  "quizType": "multiple_choice"
}
```

### 3. Generate Flashcards
```
POST /generate-flashcards
Content-Type: application/json

{
  "content": "Machine learning concepts...",
  "numberOfCards": 10,
  "difficulty": "medium",
  "cardType": "concept",
  "language": "english"
}
```

### 4. Generate Note from Image
```
POST /generate-note-from-image
Content-Type: application/json

{
  "image": "base64_encoded_image_data",
  "mimeType": "image/jpeg"
}
```

### 5. Convert Language
```
POST /convert-language
Content-Type: application/json

{
  "content": "Hello, how are you?",
  "sourceLanguage": "english",
  "targetLanguage": "hindi"
}
```

## Local Development

### Prerequisites
- Python 3.10+
- 8GB+ RAM (16GB recommended for better performance)
- GPU (optional, but recommended)

### Setup

1. Install dependencies:
```bash
pip install -r requirements.txt
```

2. Run the server:
```bash
python app.py
```

3. Test the API:
```bash
curl http://localhost:7860/
```

## Integration with FlashMind Backend

Once deployed, update your FlashMind backend configuration:

1. Set environment variable:
```env
AI_PROVIDER=huggingface
HUGGINGFACE_API_URL=https://YOUR_USERNAME-flashmind-ai-service.hf.space
```

2. The backend will automatically route AI requests to your Hugging Face Space

## Performance Considerations

### Free Tier (CPU)
- Response time: 10-30 seconds per request
- Suitable for: Testing and low-traffic applications
- Limitations: May timeout on complex requests

### Paid Tier (GPU)
- Response time: 2-5 seconds per request
- Suitable for: Production use
- Cost: ~$0.60/hour for T4 GPU

## Troubleshooting

### Models not loading
- Check Space logs in Hugging Face
- Ensure sufficient RAM/disk space
- Try smaller models if running on CPU

### Timeout errors
- Increase timeout in backend configuration
- Consider upgrading to GPU Space
- Use smaller models or reduce max_length

### Out of memory
- Reduce batch sizes
- Use quantized models
- Upgrade Space hardware

## Alternative Models

If you need faster/better performance, consider these alternatives:

**Text Generation:**
- `google/flan-t5-large` (smaller, faster)
- `meta-llama/Llama-2-13b-chat-hf` (better quality, requires GPU)

**Image-to-Text:**
- `nlpconnect/vit-gpt2-image-captioning` (faster, less accurate)
- `microsoft/git-large-textcaps` (better for text in images)

**Translation:**
- `facebook/nllb-200-distilled-600M` (supports 200+ languages)

## License

Apache 2.0
