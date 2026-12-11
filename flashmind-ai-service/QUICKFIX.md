# Quick Fix for Hugging Face Deployment

## Issue Summary
1. ✅ NumPy compatibility - Fixed in requirements.txt
2. ✅ README.md YAML frontmatter - Added
3. ⚠️ Model compatibility - Switched to Flan-T5

## Files to Push to Hugging Face

You should push these files from your `flashmind-ai-service` directory:

```bash
cd c:\Users\satya\Desktop\projects\FlashMind\flashmind-ai-service

# Add the updated README with YAML frontmatter
git add README.md

# Add requirements with NumPy fix
git add requirements.txt

# Add all other files
git add .

# Commit
git commit -m "Fix NumPy compatibility and add HF Space configuration"

# Push
git push
```

## What Was Fixed

### 1. requirements.txt
Added:
- `numpy<2.0.0` - Forces NumPy 1.x to avoid compatibility issues
- `tokenizers==0.15.2` - Specific tokenizer version for stability

### 2. README.md
Added YAML frontmatter at the top:
```yaml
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
```

### 3. Model Selection
Changed from `mistralai/Mistral-7B-Instruct-v0.2` to `google/flan-t5-large` because:
- Flan-T5 is more stable and compatible
- Smaller model size (780MB vs 14GB)
- Better for CPU inference
- No tokenizer compatibility issues

## Expected Build Time

- **First build**: 10-15 minutes (downloading models)
- **Model downloads**:
  - Flan-T5-Large: ~780MB
  - BLIP: ~1.8GB
  - Translation models: ~300MB each
  
**Total**: ~3.5GB of models

## After Deployment

Once your Space is running, test it:

```bash
# Health check
curl https://YOUR_USERNAME-flashmind-ai-service.hf.space/

# Test quiz generation
curl -X POST https://YOUR_USERNAME-flashmind-ai-service.hf.space/generate-quiz \
  -H "Content-Type: application/json" \
  -d '{"content":"Python is a programming language","numberOfQuestions":2,"quizType":"multiple_choice"}'
```

## Update FlashMind Backend

Once deployed, update your backend `.env`:

```env
AI_PROVIDER=huggingface
HUGGINGFACE_API_URL=https://YOUR_USERNAME-flashmind-ai-service.hf.space
```

Then restart your backend:
```bash
cd c:\Users\satya\Desktop\projects\FlashMind\backend\ai-service
npm run dev
```

## Troubleshooting

If the Space still fails:

1. **Check Logs**: Go to your Space page > "Logs" tab
2. **Common Issues**:
   - Out of memory → Upgrade to paid tier or use smaller models
   - Timeout → First request takes longer (models loading)
   - 503 errors → Space is sleeping, wait for wake-up

## Alternative: Use Smaller Models

If you want faster performance on free tier, edit `.env` in your Space settings:

```env
TEXT_MODEL=google/flan-t5-base
IMAGE_MODEL=nlpconnect/vit-gpt2-image-captioning
```

This will use smaller, faster models (but slightly lower quality).
