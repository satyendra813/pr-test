const axios = require('axios');

class TTSService {
    constructor() {
        this.apiKey = process.env.ELEVENLABS_API_KEY;
        this.baseUrl = 'https://api.elevenlabs.io/v1';
        this.defaultVoiceId = 'pNInz6obpgDQGcFmaJgB'; // Default voice ID
    }

    /**
     * Convert text to speech using ElevenLabs API
     * @param {string} text - The text to convert to speech
     * @param {string} voiceId - Optional voice ID (defaults to defaultVoiceId)
     * @returns {Promise<Buffer>} - Audio buffer
     */
    async textToSpeech(text, voiceId = this.defaultVoiceId) {
        try {
            const response = await axios.post(
                `${this.baseUrl}/text-to-speech/${voiceId}`,
                {
                    text: text,
                    model_id: 'eleven_monolingual_v1',
                    voice_settings: {
                        stability: 0.5,
                        similarity_boost: 0.75,
                        style: 0.0,
                        use_speaker_boost: true
                    }
                },
                {
                    headers: {
                        'Accept': 'audio/mpeg',
                        'Content-Type': 'application/json',
                        'xi-api-key': this.apiKey
                    },
                    responseType: 'arraybuffer'
                }
            );

            return response.data;
        } catch (error) {
            console.error('ElevenLabs API Error:', error.response?.data || error.message);
            throw new Error('Failed to generate speech');
        }
    }

    /**
     * Get available voices from ElevenLabs
     * @returns {Promise<Array>} - List of available voices
     */
    async getVoices() {
        try {
            const response = await axios.get(`${this.baseUrl}/voices`, {
                headers: {
                    'xi-api-key': this.apiKey
                }
            });
            return response.data;
        } catch (error) {
            console.error('Error fetching voices:', error);
            throw new Error('Failed to fetch voices');
        }
    }

    /**
     * Generate audio for a story
     * @param {string} content - Story content
     * @param {string} voiceId - Optional voice ID
     * @returns {Promise<Buffer>} - Audio buffer
     */
    async generateStoryAudio(content, voiceId = this.defaultVoiceId) {
        try {
            // Split content into chunks if it's too long (ElevenLabs has a limit)
            const chunks = this.splitTextIntoChunks(content);
            const audioChunks = [];

            for (const chunk of chunks) {
                const audioBuffer = await this.textToSpeech(chunk, voiceId);
                audioChunks.push(audioBuffer);
            }

            // Combine audio chunks if there are multiple
            if (audioChunks.length === 1) {
                return audioChunks[0];
            }

            // TODO: Implement audio concatenation if needed
            // For now, return the first chunk if there are multiple
            return audioChunks[0];
        } catch (error) {
            console.error('Error generating story audio:', error);
            throw new Error('Failed to generate story audio');
        }
    }

    /**
     * Split text into chunks for processing
     * @param {string} text - Text to split
     * @param {number} maxLength - Maximum length per chunk
     * @returns {Array<string>} - Array of text chunks
     */
    splitTextIntoChunks(text, maxLength = 4000) {
        const chunks = [];
        let currentChunk = '';

        // Split by sentences
        const sentences = text.match(/[^.!?]+[.!?]+/g) || [text];

        for (const sentence of sentences) {
            if ((currentChunk + sentence).length <= maxLength) {
                currentChunk += sentence;
            } else {
                if (currentChunk) chunks.push(currentChunk.trim());
                currentChunk = sentence;
            }
        }

        if (currentChunk) {
            chunks.push(currentChunk.trim());
        }

        return chunks;
    }
}

module.exports = new TTSService(); 