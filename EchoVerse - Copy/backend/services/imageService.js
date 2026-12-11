const axios = require('axios');
const { GoogleGenerativeAI } = require('@google/generative-ai');

class ImageService {
    constructor() {
        this.genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        this.model = this.genAI.getGenerativeModel({ model: 'gemini-pro' });
        this.pexelsApiKey = process.env.PEXELS_API_KEY;
    }

    /**
     * Generate image prompts using Gemini AI
     * @param {string} text - Text to analyze and generate prompts for
     * @returns {Promise<Object>} - Object containing banner and image prompts
     */
    async generateImagePrompts(text) {
        try {
            // First, analyze the text content
            const analysisPrompt = `Analyze this text and determine its main theme, emotion, and content type: "${text}"
            
            Return the analysis in this JSON format:
            {
                "theme": "main theme of the text",
                "emotion": "primary emotion expressed",
                "contentType": "type of content (e.g., romantic, business, educational, story, etc.)"
            }`;

            const analysisResult = await this.model.generateContent(analysisPrompt);
            const analysisResponse = await analysisResult.response;
            const analysisText = analysisResponse.text();
            const analysisMatch = analysisText.match(/\{[\s\S]*\}/);
            const analysis = analysisMatch ? JSON.parse(analysisMatch[0]) : {
                theme: "general",
                emotion: "neutral",
                contentType: "general"
            };

            // Generate image prompts based on the analysis
            const prompt = `Given this text: "${text}"

            The text has been analyzed as:
            - Theme: ${analysis.theme}
            - Emotion: ${analysis.emotion}
            - Content Type: ${analysis.contentType}

            Generate 4 specific image prompts that match the text's theme, emotion, and content type:

            1. A banner image prompt that represents the main theme and emotion
            2. Three detailed image prompts that illustrate key elements from the text

            Return the response in this exact JSON format:
            {
                "banner": "detailed banner image prompt matching the theme and emotion",
                "images": [
                    "first image prompt focusing on a key element",
                    "second image prompt highlighting another aspect",
                    "third image prompt representing an important concept"
                ]
            }`;

            const result = await this.model.generateContent(prompt);
            const response = await result.response;
            const textResponse = response.text();

            // Extract JSON from response
            const jsonMatch = textResponse.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                return JSON.parse(jsonMatch[0]);
            }

            // Fallback prompts if parsing fails
            return {
                banner: `${analysis.theme} themed banner for: ${text}`,
                images: [
                    `Key element from the text: ${text.substring(0, 50)}`,
                    `Important aspect from the text: ${text.substring(0, 50)}`,
                    `Main concept from the text: ${text.substring(0, 50)}`
                ]
            };
        } catch (error) {
            console.error('Gemini prompt generation error:', error);
            // Return fallback prompts
            return {
                banner: `Themed banner for: ${text}`,
                images: [
                    `Illustration of: ${text.substring(0, 50)}`,
                    `Artistic vision of: ${text.substring(0, 50)}`,
                    `Creative concept: ${text.substring(0, 50)}`
                ]
            };
        }
    }

    /**
     * Generate an image using Pexels API
     * @param {string} prompt - Image prompt
     * @param {string} type - Image type ('banner' or 'image')
     * @returns {Promise<Buffer>} - Image buffer
     */
    async generateImage(prompt, type = 'image') {
        try {
            const response = await axios.get('https://api.pexels.com/v1/search', {
                params: {
                    query: prompt,
                    orientation: type === 'banner' ? 'landscape' : 'square',
                    per_page: 1
                },
                headers: {
                    'Authorization': this.pexelsApiKey
                }
            });

            if (!response.data || !response.data.photos || !response.data.photos[0]) {
                throw new Error('No image found');
            }

            // Download the image
            const imageResponse = await axios.get(response.data.photos[0].src.large, {
                responseType: 'arraybuffer'
            });

            return Buffer.from(imageResponse.data);
        } catch (error) {
            console.error('Image generation error:', error);
            // Fallback to a placeholder image if API fails
            const fallbackResponse = await axios.get('https://picsum.photos/800/600', {
                responseType: 'arraybuffer'
            });
            return Buffer.from(fallbackResponse.data);
        }
    }

    /**
     * Generate all images for a story
     * @param {string} content - Story content
     * @returns {Promise<Object>} - Object containing banner and story images
     */
    async generateStoryImages(content) {
        try {
            // Generate prompts
            const prompts = await this.generateImagePrompts(content);

            // Generate banner image
            const bannerImage = await this.generateImage(prompts.banner, 'banner');

            // Generate story images
            const storyImages = await Promise.all(
                prompts.images.map(prompt => this.generateImage(prompt, 'image'))
            );

            return {
                banner: bannerImage,
                images: storyImages
            };
        } catch (error) {
            console.error('Error generating story images:', error);
            throw new Error('Failed to generate story images');
        }
    }
}

module.exports = new ImageService(); 