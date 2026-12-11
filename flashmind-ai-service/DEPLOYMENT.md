# Hugging Face AI Service - Deployment Guide

This guide will help you deploy the FlashMind AI service to Hugging Face Spaces.

## Prerequisites

1. **Hugging Face Account**: Create a free account at [huggingface.co](https://huggingface.co)
2. **Git**: Ensure Git is installed on your system
3. **Git LFS**: Install Git Large File Storage for model files

## Step 1: Create a New Hugging Face Space

1. Go to [Hugging Face Spaces](https://huggingface.co/spaces)
2. Click **"Create new Space"**
3. Configure your Space:
   - **Owner**: Your username or organization
   - **Space name**: `flashmind-ai-service` (or your preferred name)
   - **License**: Apache 2.0
   - **Select the Space SDK**: Choose **Docker**
   - **Space hardware**: 
     - **Free tier (CPU basic)**: Good for testing, slower responses (10-30s)
     - **Paid tier (T4 GPU)**: Recommended for production (~$0.60/hour), faster responses (2-5s)
   - **Visibility**: Public or Private (your choice)

4. Click **"Create Space"**

## Step 2: Clone Your Space Repository

```bash
# Clone the Space repository
git clone https://huggingface.co/spaces/YOUR_USERNAME/flashmind-ai-service
cd flashmind-ai-service

# Initialize Git LFS
git lfs install
```

## Step 3: Copy Service Files

Copy all files from the `huggingface-service` directory to your cloned Space:

```bash
# On Windows (from FlashMind project root)
xcopy /E /I huggingface-service\* flashmind-ai-service\

# On Linux/Mac
cp -r huggingface-service/* flashmind-ai-service/
```

## Step 4: Configure Environment Variables (Optional)

If you want to use different models, create a `.env` file in your Space:

```env
TEXT_MODEL=mistralai/Mistral-7B-Instruct-v0.2
IMAGE_MODEL=Salesforce/blip-image-captioning-large
TRANS_EN_HI=Helsinki-NLP/opus-mt-en-hi
TRANS_HI_EN=Helsinki-NLP/opus-mt-hi-en
PORT=7860
```

You can also set these in the Hugging Face Space settings UI under "Settings" > "Variables and secrets"

## Step 5: Push to Hugging Face

```bash
cd flashmind-ai-service

# Add all files
git add .

# Commit changes
git commit -m "Initial deployment of FlashMind AI service"

# Push to Hugging Face
git push
```

## Step 6: Wait for Build

1. Go to your Space page: `https://huggingface.co/spaces/YOUR_USERNAME/flashmind-ai-service`
2. The Space will automatically build (this may take 5-15 minutes)
3. You'll see build logs in the "Logs" tab
4. Once complete, the Space status will show "Running"

## Step 7: Test Your Deployment

Once running, test the API:

```bash
# Health check
curl https://YOUR_USERNAME-flashmind-ai-service.hf.space/

# Test quiz generation
curl -X POST https://YOUR_USERNAME-flashmind-ai-service.hf.space/generate-quiz \
  -H "Content-Type: application/json" \
  -d '{
    "content": "Python is a high-level programming language",
    "numberOfQuestions": 3,
    "quizType": "multiple_choice"
  }'
```

## Step 8: Configure FlashMind Backend

Update your FlashMind backend environment variables:

```env
# In backend/ai-service/.env
AI_PROVIDER=huggingface
HUGGINGFACE_API_URL=https://YOUR_USERNAME-flashmind-ai-service.hf.space
```

Restart your backend service:

```bash
cd backend/ai-service
npm run dev
```

## Troubleshooting

### Space is stuck on "Building"
- Check the "Logs" tab for error messages
- Ensure all files were pushed correctly
- Verify Dockerfile syntax

### "Out of Memory" errors
- Reduce model sizes in environment variables
- Upgrade to GPU Space
- Use quantized models

### Slow responses (30+ seconds)
- This is normal on free CPU tier
- Consider upgrading to GPU Space
- Use smaller/faster models

### Models not loading
- Check Space logs for download errors
- Ensure sufficient disk space (upgrade Space tier if needed)
- Verify model names are correct

### API returns 503 errors
- Space may be sleeping (free tier sleeps after inactivity)
- First request after sleep will be slow as models reload
- Consider paid tier for always-on service

## Upgrading to GPU

For better performance:

1. Go to Space Settings
2. Under "Space hardware", select **T4 small** or **T4 medium**
3. Click "Update"
4. Space will restart with GPU access

**Cost**: ~$0.60/hour for T4 small

## Alternative: Using Hugging Face Inference API

If you prefer not to host your own Space, you can use Hugging Face's Inference API:

1. Get API token from [huggingface.co/settings/tokens](https://huggingface.co/settings/tokens)
2. Modify `huggingface.service.js` to use Inference API endpoints
3. Set `HUGGINGFACE_API_TOKEN` in backend environment

This approach has per-request pricing but no hosting costs.

## Monitoring and Logs

- **View logs**: Space page > "Logs" tab
- **Monitor usage**: Space page > "Analytics" tab
- **Check status**: Space page shows "Running", "Building", or "Error"

## Updating Your Service

To update the service:

```bash
cd flashmind-ai-service

# Make your changes to app.py or other files

# Commit and push
git add .
git commit -m "Update service"
git push
```

The Space will automatically rebuild and redeploy.

## Next Steps

1. Test all endpoints with your FlashMind frontend
2. Monitor response times and quality
3. Adjust models based on performance needs
4. Consider GPU upgrade for production use
5. Set up monitoring and alerts

## Support

- **Hugging Face Docs**: [huggingface.co/docs/hub/spaces](https://huggingface.co/docs/hub/spaces)
- **Community Forum**: [discuss.huggingface.co](https://discuss.huggingface.co)
- **Discord**: [Hugging Face Discord](https://hf.co/join/discord)
