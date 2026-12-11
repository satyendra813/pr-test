from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional, Dict, Any
from contextlib import asynccontextmanager
import torch
from transformers import (
    AutoTokenizer, 
    AutoModelForCausalLM,
    AutoModelForSeq2SeqLM,
    BlipProcessor, 
    BlipForConditionalGeneration,
    pipeline
)
from PIL import Image
import base64
import io
import json
import logging
import os

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Global model storage
models = {}

# Model configurations
MODEL_CONFIG = {
    "text_generation": os.getenv("TEXT_MODEL", "google/flan-t5-large"),
    "image_to_text": os.getenv("IMAGE_MODEL", "Salesforce/blip-image-captioning-large"),
    "translation_en_hi": os.getenv("TRANS_EN_HI", "Helsinki-NLP/opus-mt-en-hi"),
    "translation_hi_en": os.getenv("TRANS_HI_EN", "Helsinki-NLP/opus-mt-hi-en"),
}

# Request/Response Models
class QuizGenerationRequest(BaseModel):
    content: Optional[str] = None
    numberOfQuestions: int
    quizType: str  # multiple_choice, true_false, fill_blank
    customPrompt: Optional[str] = None
    source: Optional[str] = None

class FlashcardGenerationRequest(BaseModel):
    content: Optional[str] = None
    numberOfCards: int
    difficulty: str
    cardType: str
    language: Optional[str] = "english"
    customPrompt: Optional[str] = None

class ImageToTextRequest(BaseModel):
    image: str  # base64 encoded
    mimeType: str

class TranslationRequest(BaseModel):
    content: str
    sourceLanguage: str  # english or hindi
    targetLanguage: str  # english or hindi

class QuizResponse(BaseModel):
    questions: List[Dict[str, Any]]

class FlashcardResponse(BaseModel):
    flashcards: List[Dict[str, Any]]

class ImageToTextResponse(BaseModel):
    noteContent: Dict[str, str]

class TranslationResponse(BaseModel):
    translatedContent: str
    sourceLanguage: str
    targetLanguage: str


def load_models():
    """Load all required models at startup"""
    global models
    
    try:
        logger.info("Loading models...")
        device = "cuda" if torch.cuda.is_available() else "cpu"
        logger.info(f"Using device: {device}")
        
        # Load text generation model (for quiz/flashcard generation)
        logger.info(f"Loading text generation model: {MODEL_CONFIG['text_generation']}")
        models["text_tokenizer"] = AutoTokenizer.from_pretrained(MODEL_CONFIG["text_generation"])
        models["text_model"] = AutoModelForSeq2SeqLM.from_pretrained(
            MODEL_CONFIG["text_generation"],
            torch_dtype=torch.float16 if device == "cuda" else torch.float32,
            device_map="auto" if device == "cuda" else None,
            low_cpu_mem_usage=True
        )
        if device == "cpu":
            models["text_model"] = models["text_model"].to(device)
        
        # Load image-to-text model
        logger.info(f"Loading image-to-text model: {MODEL_CONFIG['image_to_text']}")
        models["image_processor"] = BlipProcessor.from_pretrained(MODEL_CONFIG["image_to_text"])
        models["image_model"] = BlipForConditionalGeneration.from_pretrained(
            MODEL_CONFIG["image_to_text"],
            torch_dtype=torch.float16 if device == "cuda" else torch.float32
        ).to(device)
        
        # Load translation models
        logger.info("Loading translation models...")
        models["translator_en_hi"] = pipeline(
            "translation",
            model=MODEL_CONFIG["translation_en_hi"],
            device=0 if device == "cuda" else -1
        )
        models["translator_hi_en"] = pipeline(
            "translation",
            model=MODEL_CONFIG["translation_hi_en"],
            device=0 if device == "cuda" else -1
        )
        
        logger.info("All models loaded successfully!")
        
    except Exception as e:
        logger.error(f"Error loading models: {str(e)}")
        raise


def generate_text(prompt: str, max_length: int = None, temperature: float = 0.7, top_p: float = 0.9) -> str:
    """Generate text using the loaded language model"""
    try:
        device = "cuda" if torch.cuda.is_available() else "cpu"
        
        inputs = models["text_tokenizer"](prompt, return_tensors="pt").to(device)
        
        with torch.no_grad():
            outputs = models["text_model"].generate(
                **inputs,
                max_new_tokens=max_length,
                temperature=temperature,
                top_p=top_p,
                do_sample=True,
                pad_token_id=models["text_tokenizer"].eos_token_id
            )
        
        generated_text = models["text_tokenizer"].decode(outputs[0], skip_special_tokens=True)
        
        # Remove the prompt from the output
        if generated_text.startswith(prompt):
            generated_text = generated_text[len(prompt):].strip()
        
        return generated_text
        
    except Exception as e:
        logger.error(f"Error generating text: {str(e)}")
        raise


def extract_json_from_text(text: str) -> Any:
    """Extract and parse JSON from generated text"""
    try:
        # Remove markdown code blocks
        text = text.replace("```json", "").replace("```", "").strip()
        
        # Find JSON array or object
        start_idx = -1
        for char in ['[', '{']:
            idx = text.find(char)
            if idx != -1 and (start_idx == -1 or idx < start_idx):
                start_idx = idx
        
        if start_idx == -1:
            raise ValueError("No JSON structure found in text")
        
        # Find matching closing bracket
        bracket_map = {'[': ']', '{': '}'}
        opening = text[start_idx]
        closing = bracket_map[opening]
        
        count = 0
        end_idx = -1
        for i in range(start_idx, len(text)):
            if text[i] == opening:
                count += 1
            elif text[i] == closing:
                count -= 1
                if count == 0:
                    end_idx = i + 1
                    break
        
        if end_idx == -1:
            raise ValueError("No matching closing bracket found")
        
        json_str = text[start_idx:end_idx]
        return json.loads(json_str)
        
    except json.JSONDecodeError as e:
        logger.error(f"JSON parsing error: {str(e)}")
        logger.error(f"Text: {text[:500]}")
        raise ValueError(f"Failed to parse JSON: {str(e)}")



@asynccontextmanager
async def lifespan(app: FastAPI):
    """Load models on startup and cleanup on shutdown"""
    load_models()
    yield
    # Cleanup if needed
    logger.info("Shutting down...")

# Initialize FastAPI app with lifespan
app = FastAPI(
    title="FlashMind AI Service", 
    version="1.0.0",
    lifespan=lifespan
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Configure this based on your needs
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def root():
    """Health check endpoint"""
    return {
        "status": "healthy",
        "service": "FlashMind AI Service",
        "models_loaded": len(models) > 0
    }


@app.post("/generate-quiz", response_model=QuizResponse)
async def generate_quiz(request: QuizGenerationRequest):
    """Generate quiz questions based on content or custom prompt"""
    try:
        logger.info(f"Generating {request.numberOfQuestions} {request.quizType} questions")
        
        # Build the prompt based on quiz type
        prompt = ""
        if request.customPrompt and request.source == "custom":
            prompt += f"Based on the following custom requirement.\nCustom Requirement: {request.customPrompt}\n"
        elif request.content:
            prompt += f"From the provided source content.\nContent: {request.content}\n"
        else:
            raise HTTPException(status_code=400, detail="Must provide either content or custom prompt")
        
        prompt += f"Quiz Type: {request.quizType}\n"
        prompt += f"For each question, provide both English and Hindi versions for all fields.\n"
        prompt += f"Return a valid JSON array where each question has the following structure:\n"
        
        if request.quizType == "multiple_choice":
            prompt += """{
    "question": { "en": "The question in English", "hi": "The question in Hindi" },
    "options": [
        { "key": "a", "en": "Option A in English", "hi": "Option A in Hindi" },
        { "key": "b", "en": "Option B in English", "hi": "Option B in Hindi" },
        { "key": "c", "en": "Option C in English", "hi": "Option C in Hindi" },
        { "key": "d", "en": "Option D in English", "hi": "Option D in Hindi" }
    ],
    "correctAnswerKey": "a",
    "explanation": { "en": "Explanation in English", "hi": "Explanation in Hindi" }
}"""
        elif request.quizType == "true_false":
            prompt += """{
    "question": { "en": "The statement in English", "hi": "The statement in Hindi" },
    "options": [
        { "key": "a", "en": "True", "hi": "सही" },
        { "key": "b", "en": "False", "hi": "गलत" }
    ],
    "correctAnswerKey": "a",
    "explanation": { "en": "Explanation in English", "hi": "Explanation in Hindi" }
}"""
        elif request.quizType == "fill_blank":
            prompt += """{
    "question": { "en": "The question with [BLANK] in English", "hi": "The question with [BLANK] in Hindi" },
    "options": [
        { "key": "a", "en": "The answer in English", "hi": "The answer in Hindi" }
    ],
    "correctAnswerKey": "a",
    "explanation": { "en": "Explanation in English", "hi": "Explanation in Hindi" }
}"""
        
        prompt += f"\n\nGenerate exactly {request.numberOfQuestions} unique questions."
        prompt += "\nMake sure questions are unique, educational, clear, and test understanding."
        prompt += "\nReturn ONLY the JSON array, with no other text, comments, or markdown formatting."
        
        # Generate text
        generated_text = generate_text(prompt, max_length=2048)
        
        # Extract and parse JSON
        questions = extract_json_from_text(generated_text)
        
        if not isinstance(questions, list):
            questions = [questions]
        
        logger.info(f"Successfully generated {len(questions)} questions")
        
        return QuizResponse(questions=questions)
        
    except Exception as e:
        logger.error(f"Error generating quiz: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Failed to generate quiz: {str(e)}")


@app.post("/generate-flashcards", response_model=FlashcardResponse)
async def generate_flashcards(request: FlashcardGenerationRequest):
    """Generate flashcards based on content or custom prompt"""
    try:
        logger.info(f"Generating {request.numberOfCards} flashcards")
        
        # Build the prompt
        prompt = ""
        if request.customPrompt:
            prompt += f"Create {request.numberOfCards} flashcards based on the following custom requirement.\nCustom Requirement: {request.customPrompt}\n"
        elif request.content:
            prompt += f"Create {request.numberOfCards} flashcards from the following content.\nContent: {request.content}\n"
        else:
            raise HTTPException(status_code=400, detail="Must provide either content or custom prompt")
        
        prompt += f"Difficulty: {request.difficulty}\n"
        prompt += f"Card Type: {request.cardType}\n"
        
        if request.language and request.language.lower() == "hindi":
            prompt += "Generate the flashcards in Hindi.\n"
        else:
            prompt += "Generate the flashcards in English.\n"
        
        prompt += f"""Please return a JSON array where each flashcard has the following structure:
{{
  "frontContent": "Question or prompt",
  "backContent": "Answer or explanation",
  "difficulty": "{request.difficulty}"
}}
Make sure the flashcards are educational, clear, and appropriate for the difficulty level.
Return only the JSON array, no additional text."""
        
        # Generate text
        generated_text = generate_text(prompt, max_length=2048)
        
        # Extract and parse JSON
        flashcards = extract_json_from_text(generated_text)
        
        if not isinstance(flashcards, list):
            flashcards = [flashcards]
        
        logger.info(f"Successfully generated {len(flashcards)} flashcards")
        
        return FlashcardResponse(flashcards=flashcards)
        
    except Exception as e:
        logger.error(f"Error generating flashcards: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Failed to generate flashcards: {str(e)}")



class GenericGenerationRequest(BaseModel):
    prompt: str
    max_length: Optional[int] = 2048
    temperature: Optional[float] = 0.4
    top_p: Optional[float] = 0.9
class GenericGenerationResponse(BaseModel):
    generated_text: str

@app.post("/generate-text", response_model=GenericGenerationResponse)
async def generate_text_endpoint(request: GenericGenerationRequest):
    """Generic text generation endpoint"""
    try:
        logger.info(f"Generating text with length {request.max_length}")
        generated_text = generate_text(
            request.prompt, 
            max_length=request.max_length, 
            top_p=request.top_p,
            temperature=request.temperature
        )
        return GenericGenerationResponse(generated_text=generated_text)
    except Exception as e:
        logger.error(f"Error generating text: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Failed to generate text: {str(e)}")

@app.post("/generate-note-from-image", response_model=ImageToTextResponse)
async def generate_note_from_image(request: ImageToTextRequest):
    """Generate structured notes from an image"""
    try:
        logger.info("Processing image to generate notes")
        
        # Decode base64 image
        image_data = base64.b64decode(request.image)
        image = Image.open(io.BytesIO(image_data))
        
        # Convert to RGB if necessary
        if image.mode != "RGB":
            image = image.convert("RGB")
        
        # Generate caption/description
        device = "cuda" if torch.cuda.is_available() else "cpu"
        inputs = models["image_processor"](image, return_tensors="pt").to(device)
        
        with torch.no_grad():
            out = models["image_model"].generate(**inputs, max_length=500)
        
        caption = models["image_processor"].decode(out[0], skip_special_tokens=True)
        
        logger.info(f"Generated caption: {caption}")
        
        # Use text generation to create structured notes
        # We use a standard prompt here, but the JS service can use /generate-text 
        # for other image-related tasks if we exposed the image embedding.
        # For now, we stick to this specific logic for this endpoint as it involves the blip model.
        
        prompt = f"""Based on the following image description, create structured notes.

Image Description: {caption}

Create detailed, organized notes with:
1. Clear headings and sections
2. Key points in bullet format
3. Any important details or concepts

Return a JSON object with this structure:
{{
    "primaryLanguage": "English",
    "englishNoteContent": "Detailed notes in English with proper formatting",
    "hindiNoteContent": "Detailed notes in Hindi with proper formatting"
}}

Return ONLY the JSON object, no other text.

"""
        
        generated_text = generate_text(prompt, max_length=1024)
        
        # Try to parse it to ensure it's valid, but return as object
        try:
             note_content = extract_json_from_text(generated_text)
        except:
             # Fallback if strict parsing fails - perhaps return raw text or empty structure
             # For now we'll let the error propagate or return what we have
             logger.warn("JSON extraction in Python failed, returning raw text split attempt if possible")
             note_content = {
                 "primaryLanguage": "English",
                 "englishNoteContent": generated_text,
                 "hindiNoteContent": ""
             }

        logger.info("Successfully generated notes from image")
        
        return ImageToTextResponse(noteContent=note_content)
        
    except Exception as e:
        logger.error(f"Error processing image: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Failed to process image: {str(e)}")


@app.post("/convert-language", response_model=TranslationResponse)
async def convert_language(request: TranslationRequest):
    """Translate text between English and Hindi"""
    try:
        logger.info(f"Translating from {request.sourceLanguage} to {request.targetLanguage}")
        
        source_lang = request.sourceLanguage.lower()
        target_lang = request.targetLanguage.lower()
        
        if source_lang not in ["english", "hindi"] or target_lang not in ["english", "hindi"]:
            raise HTTPException(
                status_code=400,
                detail="Source and target languages must be 'english' or 'hindi'"
            )
        
        if source_lang == target_lang:
            return TranslationResponse(
                translatedContent=request.content,
                sourceLanguage=request.sourceLanguage,
                targetLanguage=request.targetLanguage
            )
        
        # Select appropriate translator
        if source_lang == "english" and target_lang == "hindi":
            translator = models["translator_en_hi"]
        else:
            translator = models["translator_hi_en"]
        
        # Translate in chunks if content is too long
        max_chunk_length = 500
        if len(request.content) > max_chunk_length:
            # Split by sentences or paragraphs
            chunks = [request.content[i:i+max_chunk_length] 
                     for i in range(0, len(request.content), max_chunk_length)]
            translated_chunks = []
            
            for chunk in chunks:
                result = translator(chunk, max_length=512)
                translated_chunks.append(result[0]["translation_text"])
            
            translated_content = " ".join(translated_chunks)
        else:
            result = translator(request.content, max_length=512)
            translated_content = result[0]["translation_text"]
        
        logger.info("Translation completed successfully")
        
        return TranslationResponse(
            translatedContent=translated_content,
            sourceLanguage=request.sourceLanguage,
            targetLanguage=request.targetLanguage
        )
        
    except Exception as e:
        logger.error(f"Error translating: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Failed to translate: {str(e)}")


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", 7860))
    uvicorn.run(app, host="0.0.0.0", port=port)
