const { GoogleGenerativeAI } = require("@google/generative-ai");
const config = require("../config");
const logger = require("../utils/logger");

const genAI = new GoogleGenerativeAI(config.geminiApiKey);

// A small number of questions can be generated directly.
const DIRECT_GENERATION_THRESHOLD = 15; // Reduced from 25 to avoid truncation
const MAX_RETRIES = 2; // Max retries per API call.

/**
 * Main function to generate questions. Automatically uses the best strategy.
 * @param {string} basePrompt - The prompt containing JSON structure and other rules.
 * @param {number} totalQuestions - The total number of questions requested.
 * @param {string|object} content - The source content for the quiz. Can be a string or object with englishNoteContent/hindiNoteContent.
 * @returns {Promise<Array>} A promise that resolves to an array of question objects.
 */
const generateContent = async (basePrompt, totalQuestions, content) => {
	// Normalize content to string format and check if it's provided and not empty
	const contentText = _normalizeContent(content);
	const hasContent = contentText && contentText.length > 0;

	if (totalQuestions <= DIRECT_GENERATION_THRESHOLD) {
		// For small amounts, a single direct request is fast and effective.
		logger.info(`Generating ${totalQuestions} questions via single direct request.`);

		let fullPrompt;
		if (hasContent) {
			fullPrompt = `Generate as maximum as possible unique quiz questions based on the following content. Focus on creating questions that test understanding of the key concepts, facts, and information present in this content.

Content:
"""
${contentText}
"""

${basePrompt}`;
		} else {
			fullPrompt = `Generate exactly ${totalQuestions} unique quiz questions. ${basePrompt}`;
		}

		return await _executeModelRequest(fullPrompt, totalQuestions);
	} else {
		// For larger amounts, use the robust topic-based generation to ensure diversity.
		logger.info(`Question count (${totalQuestions}) is high. Using Topic-Based Generation strategy.`);
		return await _generateByTopic(basePrompt, totalQuestions, content);
	}
};

/**
 * Helper function to normalize content into a string format.
 * Handles both direct string content and object content with englishNoteContent/hindiNoteContent.
 * @param {string|object} content - The content to normalize
 * @returns {string} The normalized content as a string
 */
const _normalizeContent = (content) => {
	if (!content) {
		return '';
	}

	// If content is already a string, return it as-is
	if (typeof content === 'string') {
		return content;
	}

	// If content is an object with note properties, combine them
	if (typeof content === 'object' && (content.englishNoteContent || content.hindiNoteContent)) {
		let combinedContent = '';

		if (content.englishNoteContent) {
			combinedContent += `English Content:\n${content.englishNoteContent}\n\n`;
		}

		if (content.hindiNoteContent) {
			combinedContent += `Hindi Content:\n${content.hindiNoteContent}`;
		}

		return combinedContent.trim();
	}

	// For any other object type, try to stringify it
	try {
		return JSON.stringify(content);
	} catch (error) {
		logger.warn('Failed to normalize content object, returning empty string');
		return '';
	}
};

/**
 * THE GOLD STANDARD METHOD: Generate questions by first identifying topics.
 * This is the best way to prevent repetition in large sets.
 * @param {string} basePrompt - The prompt with JSON rules.
 * @param {number} targetCount - The total number of questions to generate.
 * @param {string|object} content - The source content. Can be a string or object with englishNoteContent/hindiNoteContent.
 * @returns {Promise<Array>}
 */
const _generateByTopic = async (basePrompt, targetCount, content) => {
	logger.info("--- Step 1: Extracting distinct topics from content. ---");
	const allQuestions = [];

	// Normalize content to string format and check if it's provided and not empty
	const contentText = _normalizeContent(content);
	const hasContent = contentText && contentText.length > 0;

	try {
		// Dynamically decide how many topics to ask for. Aim for 3-5 questions per topic.
		const numTopics = Math.ceil(targetCount / 4);
		const questionsPerTopic = Math.ceil(targetCount / numTopics);

		let topicPrompt;
		if (hasContent) {
			topicPrompt = `Based on the following content, identify ${numTopics} distinct topics, themes, or key subject areas that can be used to create quiz questions. Return the topics as a simple JSON array of strings.

Example: ["Topic A", "Topic B", "Topic C"]

Content:
"""
${contentText}
"""`;
		} else {
			topicPrompt = `Identify ${numTopics} distinct topics, themes, or key subject areas that can be used to create quiz questions. Return the topics as a simple JSON array of strings.

Example: ["Topic A", "Topic B", "Topic C"]`;
		}

		const topicResponse = await _executeModelRequest(topicPrompt, 1, false); // No JSON fixing needed here
		const topics = Array.isArray(topicResponse) ? topicResponse : JSON.parse(topicResponse);

		if (!topics || topics.length === 0) {
			throw new Error("Failed to extract any topics from the content.");
		}
		logger.info(`Successfully extracted ${topics.length} topics. Now generating questions for each.`);

		// --- Step 2: Generate questions for each identified topic ---
		for (let i = 0; i < topics.length; i++) {
			const topic = topics[i];
			logger.info(`--- Generating questions for Topic ${i + 1}/${topics.length}: "${topic}" ---`);

			let questionPrompt;
			if (hasContent) {
				// This prompt is highly specific and focused, reducing repetition.
				questionPrompt = `Generate exactly ${questionsPerTopic} unique quiz questions **specifically about the following topic: "${topic}"** based on the provided content. Only create questions that can be answered using information from the content.

Content:
"""
${contentText}
"""

${basePrompt}`;
			} else {
				questionPrompt = `Generate exactly ${questionsPerTopic} unique quiz questions **specifically about the following topic: "${topic}"**.
${basePrompt}`;
			}

			try {
				const batchQuestions = await _executeModelRequest(questionPrompt, questionsPerTopic);
				allQuestions.push(...batchQuestions);
				logger.info(`✓ Added ${batchQuestions.length} questions for "${topic}". Total: ${allQuestions.length}`);
			} catch (batchError) {
				logger.error(`✗ Failed to generate questions for topic "${topic}". Skipping. Error: ${batchError.message}`);
			}
			// Delay between topic requests to manage rate limits
			if (i < topics.length - 1) {
				await new Promise(resolve => setTimeout(resolve, 1500));
			}
		}

		logger.info(`Topic-based generation complete. Total questions: ${allQuestions.length}`);
		return allQuestions.slice(0, targetCount); // Ensure we don't exceed the target count

	} catch (error) {
		logger.error(`Topic-based generation failed: ${error.message}.`);
		logger.warn("Falling back to the simple batching method.");
		// Fallback to the old batching method if topic extraction fails
		// Use smaller batch size (10 instead of 20) to reduce truncation risk
		return await _generateInBatches_Fallback(basePrompt, targetCount, 10, content);
	}
};


/**
 * Internal function to execute an API call with retries and basic parsing.
 * @param {string} prompt - The final prompt to send.
 * @param {number} expectedCount - The number of items we expect back.
 * @param {boolean} [fixJson=true] - Whether to run the advanced JSON repair logic.
 * @returns {Promise<any>}
 */
const _executeModelRequest = async (prompt, expectedCount, fixJson = true) => {
	let lastError = null;
	for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
		try {
			const model = genAI.getGenerativeModel({
				model: "gemini-3-pro-preview",
				generationConfig: {
					temperature: 0.4,
					topP: 0.9,
					maxOutputTokens: expectedCount > 15 ? 8192 : null, // Increase token limit for large requests
				},
			});

			logger.info(`Calling Gemini AI (Attempt ${attempt}/${MAX_RETRIES}).`);
			const result = await model.generateContent(prompt);
			const text = result.response.text().replace(/```json|```/g, "").trim();

			if (!text) throw new Error("Received an empty response from the AI.");

			const parsedResponse = fixJson ? await _fixAndParseJson(text) : JSON.parse(text);
			const items = Array.isArray(parsedResponse) ? parsedResponse : [parsedResponse];

			if (items.length > 0) {
				// Check if we got significantly fewer items than expected (possible truncation)
				if (expectedCount > 10 && items.length < expectedCount * 0.7) {
					logger.warn(`Received ${items.length} items but expected ${expectedCount}. This might be due to response truncation.`);

					// If this was our last attempt and we got some results, return what we have
					if (attempt === MAX_RETRIES) {
						logger.info(`Returning ${items.length} items from truncated response on final attempt.`);
						return items;
					}

					// Otherwise, treat as a partial failure and retry
					throw new Error(`Possible response truncation: got ${items.length} items, expected ${expectedCount}`);
				}

				return items; // Success!
			} else {
				throw new Error("Parsed response is empty.");
			}
		} catch (error) {
			lastError = error;
			logger.error(`Attempt ${attempt} failed: ${error.message}`);

			// If we're getting truncation issues, suggest using smaller batches
			if (error.message.includes('truncation') || error.message.includes('JSON')) {
				logger.warn(`JSON parsing failed for ${expectedCount} items. Consider using smaller batch sizes.`);
			}

			if (attempt < MAX_RETRIES) {
				const delay = 1500 * attempt;
				logger.info(`Retrying in ${delay / 1000}s...`);
				await new Promise(resolve => setTimeout(resolve, delay));
			}
		}
	}
	throw lastError; // All retries failed
};


/**
 * FALLBACK METHOD: A simple batching function with a stronger prompt to encourage diversity.
 * @returns {Promise<Array>}
 */
const _generateInBatches_Fallback = async (basePrompt, targetCount, batchSize, content) => {
	// Implementation is similar to the old batching, but with a much stronger prompt.
	// This is kept as a fallback in case topic generation fails.
	logger.warn("Executing fallback batch generation. Question diversity may be lower.");
	const totalBatches = Math.ceil(targetCount / batchSize);
	const allQuestions = [];

	// Normalize content to string format and check if it's provided and not empty
	const contentText = _normalizeContent(content);
	const hasContent = contentText && contentText.length > 0;

	for (let i = 0; i < totalBatches; i++) {
		const questionsInBatch = Math.min(batchSize, targetCount - allQuestions.length);
		if (questionsInBatch <= 0) break;

		let batchPrompt;
		if (hasContent) {
			batchPrompt = `You are creating a large, DIVERSE quiz set in parts based on the provided content.
This is PART ${i + 1} of ${totalBatches}.
**CRITICAL INSTRUCTION: To avoid repetition, focus on different facts, concepts, or sections of the content than you would for other parts. Do NOT repeat questions that would logically belong in an earlier part.**

Content:
"""
${contentText}
"""

Generate ${questionsInBatch} unique questions based on these rules:
${basePrompt}`;
		} else {
			batchPrompt = `You are creating a large, DIVERSE quiz set in parts.
This is PART ${i + 1} of ${totalBatches}.
**CRITICAL INSTRUCTION: To avoid repetition, focus on different facts, concepts, or sections of the content than you would for other parts. Do NOT repeat questions that would logically belong in an earlier part.**
Generate ${questionsInBatch} unique questions based on these rules:
${basePrompt}`;
		}

		try {
			const batchQuestions = await _executeModelRequest(batchPrompt, questionsInBatch);
			allQuestions.push(...batchQuestions);
		} catch (error) {
			logger.error(`Fallback Batch ${i + 1} failed and will be skipped.`)
		}
	}
	return allQuestions;
};


/**
 * A helper function containing robust JSON parsing and fixing logic.
 * It can handle trailing commas, truncated JSON, and extract valid JSON from malformed responses.
 * @param {string} text - The raw text response from the AI.
 * @returns {Promise<any>} The parsed JSON object or array.
 */
const _fixAndParseJson = async (text) => {
	const originalText = text; // Keep a copy for logging
	if (!text || text.trim() === "") {
		throw new Error("Cannot parse an empty string.");
	}

	// Strategy 1: Try to parse the raw text directly
	try {
		return JSON.parse(text);
	} catch (e) {
		logger.warn("Initial JSON parse failed. Attempting cleanup strategies...");
	}

	// Strategy 2: Remove markdown fences and try again
	let fixedText = text.replace(/```json|```/g, "").trim();
	try {
		return JSON.parse(fixedText);
	} catch (e) {
		// This is common, so we don't log a warning here. We proceed to other strategies.
	}

	// Strategy 3: Fix common syntax errors like trailing commas
	let syntaxFixedText = fixedText.replace(/,\s*([}\]])/g, "$1");
	try {
		return JSON.parse(syntaxFixedText);
	} catch (e) {
		logger.warn("Syntax fix (trailing comma) failed.");
	}

	// Strategy 4: Handle truncated JSON arrays - extract complete objects
	try {
		const result = _extractValidJsonObjects(syntaxFixedText);
		if (result && result.length > 0) {
			logger.info(`Successfully extracted ${result.length} valid JSON objects from truncated response.`);
			return result;
		}
	} catch (e) {
		logger.warn(`JSON object extraction failed: ${e.message}`);
	}

	// Strategy 5: Extract the first complete JSON structure (original logic)
	try {
		// Find the first opening brace or bracket
		const firstOpen = syntaxFixedText.search(/[[{]/);
		if (firstOpen === -1) {
			throw new Error("No JSON start token '[' or '{' found.");
		}

		// Determine the corresponding closing token
		const matchingClose = syntaxFixedText[firstOpen] === '{' ? '}' : ']';

		// Find the last matching closing token
		const lastClose = syntaxFixedText.lastIndexOf(matchingClose);
		if (lastClose > firstOpen) {
			const jsonCandidate = syntaxFixedText.substring(firstOpen, lastClose + 1);
			return JSON.parse(jsonCandidate);
		} else {
			throw new Error("Could not find a matching closing token for the JSON structure.");
		}
	} catch (e) {
		logger.warn(`Final extraction logic failed. Error: ${e.message}`);
	}

	// Strategy 6: Last resort - try to salvage partial JSON
	try {
		const partialResult = _salvagePartialJson(syntaxFixedText);
		if (partialResult && partialResult.length > 0) {
			logger.warn(`Salvaged ${partialResult.length} questions from truncated JSON.`);
			return partialResult;
		}
	} catch (e) {
		logger.warn(`JSON salvage failed: ${e.message}`);
	}

	logger.debug(`Original text that failed all parsing attempts (first 1000 chars): ${originalText.substring(0, 1000)}...`);
	throw new Error("Failed to parse AI response as JSON after multiple attempts.");
};

/**
 * Extracts valid JSON objects from a potentially truncated JSON array string.
 * @param {string} text - The potentially malformed JSON text
 * @returns {Array} Array of valid JSON objects
 */
const _extractValidJsonObjects = (text) => {
	const validObjects = [];

	// Look for the start of JSON array
	const arrayStart = text.indexOf('[');
	if (arrayStart === -1) return [];

	let currentPos = arrayStart + 1;
	let braceCount = 0;
	let currentObject = '';
	let inString = false;
	let escapeNext = false;

	for (let i = currentPos; i < text.length; i++) {
		const char = text[i];

		// Handle string escaping
		if (escapeNext) {
			escapeNext = false;
			currentObject += char;
			continue;
		}

		if (char === '\\') {
			escapeNext = true;
			currentObject += char;
			continue;
		}

		// Track if we're inside a string
		if (char === '"') {
			inString = !inString;
			currentObject += char;
			continue;
		}

		// Skip processing if we're inside a string
		if (inString) {
			currentObject += char;
			continue;
		}

		// Track braces for object boundaries
		if (char === '{') {
			if (braceCount === 0) {
				currentObject = '{'; // Start new object
			} else {
				currentObject += char;
			}
			braceCount++;
		} else if (char === '}') {
			currentObject += char;
			braceCount--;

			// Complete object found
			if (braceCount === 0) {
				try {
					const parsedObject = JSON.parse(currentObject);
					validObjects.push(parsedObject);
					currentObject = '';
				} catch (e) {
					// Invalid object, skip it
					logger.warn(`Skipping invalid JSON object: ${currentObject.substring(0, 100)}...`);
					currentObject = '';
				}
			}
		} else if (braceCount > 0) {
			currentObject += char;
		}
		// Skip commas and whitespace between objects when braceCount is 0
	}

	return validObjects;
};

/**
 * Last resort function to salvage partial JSON by looking for complete question objects.
 * @param {string} text - The malformed JSON text
 * @returns {Array} Array of salvaged question objects
 */
const _salvagePartialJson = (text) => {
	const questions = [];

	// Look for question patterns in the text
	const questionRegex = /"question"\s*:\s*\{[^}]*"en"\s*:\s*"[^"]*"[^}]*\}/g;
	const matches = text.match(questionRegex);

	if (!matches) return [];

	// Try to extract complete question objects around each question match
	for (const match of matches) {
		const matchIndex = text.indexOf(match);

		// Look backwards to find the start of the object
		let start = matchIndex;
		while (start > 0 && text[start] !== '{') {
			start--;
		}

		// Look forwards to find the end of the object
		let end = matchIndex + match.length;
		let braceCount = 0;
		let foundStart = false;

		for (let i = start; i < text.length && i <= end + 2000; i++) { // Limit search scope
			if (text[i] === '{') {
				braceCount++;
				foundStart = true;
			} else if (text[i] === '}') {
				braceCount--;
				if (foundStart && braceCount === 0) {
					end = i;
					break;
				}
			}
		}

		try {
			const objectText = text.substring(start, end + 1);
			const questionObj = JSON.parse(objectText);

			// Validate it has required question structure
			if (questionObj.question && questionObj.question.en) {
				questions.push(questionObj);
			}
		} catch (e) {
			// Skip invalid objects
			continue;
		}
	}

	return questions;
};

/**
 * Processes an image with a given prompt to generate structured note data in multiple languages.
 * It expects the AI to return a JSON string, which it then parses into an object.
 * This function is now robust against common AI response formatting issues.
 *
 * @param {string} prompt The prompt to send to the AI model.
 * @param {string} image The base64 encoded image data.
 * @param {string} mimeType The MIME type of the image (e.g., "image/jpeg", "image/png").
 * @returns {Promise<{primaryLanguage: string, englishNoteContent: string, hindiNoteContent: string}>} A structured object containing the detected language and the note content in English and Hindi.
 * @throws {Error} Throws an error if the AI call fails or the response cannot be parsed into valid JSON.
 */
const generateTextFromImage = async (prompt, image, mimeType) => {
	// const model = genAI.getGenerativeModel({ model: "gemini-3-pro-preview" });
	const model = genAI.getGenerativeModel({
		model: "gemini-3-pro-preview",
		generationConfig: {
			temperature: 0.4,
			topP: 0.9,
		},
	});
	const imagePart = {
		inlineData: {
			data: image,
			mimeType,
		},
	};

	try {
		logger.info("Calling Gemini AI to analyze image and generate structured note.");
		const result = await model.generateContent([prompt, imagePart]);
		const rawResponse = result.response.text();

		if (!rawResponse || rawResponse.trim() === '') {
			logger.error("Image processing failed: AI returned an empty response.");
			throw new Error("Received an empty response from the AI for the image.");
		}

		// --- Start of Key Changes ---

		// 1. Log the raw response for easier debugging in the future.
		logger.debug(`Raw AI response for image: ${rawResponse}`);
		// 2. Use the robust _fixAndParseJson helper function.
		// This single call replaces the previous manual cleaning and parsing logic.
		const jsonObject = await _fixAndParseJson(rawResponse);

		logger.info("Successfully parsed structured note from image response.");
		return jsonObject;

		// --- End of Key Changes ---

	} catch (error) {
		// The error will now be either from the AI call itself or a true parsing failure from _fixAndParseJson.
		logger.error(`Image processing failed: ${error.message}`);
		// Propagate a user-friendly error message up to the controller.
		throw new Error("Failed to process image and generate structured note from AI service.");
	}
};

/**
 * Converts text from one language to another using AI translation.
 * Specifically designed for Hindi-English translation with formatting preservation.
 *
 * @param {string} content The text content to translate
 * @param {string} sourceLanguage The source language ('english' or 'hindi')
 * @param {string} targetLanguage The target language ('english' or 'hindi')
 * @returns {Promise<string>} The translated content
 * @throws {Error} Throws an error if the translation fails
 */
const convertLanguage = async (content, sourceLanguage, targetLanguage) => {
	if (!content || !sourceLanguage || !targetLanguage) {
		throw new Error("Content, sourceLanguage, and targetLanguage are required");
	}

	if (!['english', 'hindi'].includes(sourceLanguage.toLowerCase()) ||
		!['english', 'hindi'].includes(targetLanguage.toLowerCase())) {
		throw new Error("sourceLanguage and targetLanguage must be either 'english' or 'hindi'");
	}

	const model = genAI.getGenerativeModel({
		model: "gemini-3-pro-preview",
		generationConfig: {
			temperature: 0.3, // Lower temperature for more consistent translation
			topP: 0.9,
			maxOutputTokens: 8192, // Increased for longer content
		},
	});

	const prompt = `
		You are an expert translator specializing in English and Hindi translation.

		Your task is to translate the provided content from ${sourceLanguage} to ${targetLanguage}.

		### Instructions:
		1. Maintain the original formatting, structure, and meaning
		2. Preserve any markdown formatting, headers, lists, and special formatting
		3. Ensure the translation is natural and contextually appropriate
		4. Keep technical terms accurate and consistent
		5. Return only the translated content without any additional text or formatting
		6. Do not add any explanations, comments, or markdown code blocks

		### Content to translate:
		${content}

		### Output:
		Return only the translated content in ${targetLanguage}.
	`;

	try {
		logger.info(`Calling Gemini AI to translate from ${sourceLanguage} to ${targetLanguage}`);
		const result = await model.generateContent(prompt);
		const translatedText = result.response.text().trim();

		if (!translatedText || translatedText === '') {
			throw new Error("AI returned an empty translation");
		}

		// Remove any markdown code blocks if the AI added them
		const cleanTranslation = translatedText.replace(/```[a-z]*\n?|\n?```/g, '').trim();

		logger.info(`Successfully translated content from ${sourceLanguage} to ${targetLanguage}`);
		return cleanTranslation;

	} catch (error) {
		logger.error(`Language conversion failed: ${error.message}`);
		throw new Error(`Failed to translate content from ${sourceLanguage} to ${targetLanguage}`);
	}
};

module.exports = {
	generateContent,
	generateTextFromImage,
	convertLanguage,
};