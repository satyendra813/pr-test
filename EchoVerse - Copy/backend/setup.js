// setup.js - Initial setup script
const fs = require('fs');
const path = require('path');

console.log('🚀 Setting up TTS & Image Generation API...\n');

// Create directory structure
const directories = [
    'uploads',
    'uploads/audio',
    'uploads/images',
    'uploads/banners',
    'logs',
    'temp'
];

console.log('📁 Creating directory structure...');
directories.forEach(dir => {
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        console.log(`✅ Created: ${dir}`);
    } else {
        console.log(`✅ Exists: ${dir}`);
    }
});

// Create .env file if it doesn't exist
if (!fs.existsSync('.env')) {
    fs.copyFileSync('.env.example', '.env');
    console.log('\n📄 Created .env file from .env.example');
    console.log('⚠️  Please update the .env file with your API keys!');
} else {
    console.log('\n📄 .env file already exists');
}

// Create .gitignore if it doesn't exist
const gitignoreContent = `# Dependencies
node_modules/
npm-debug.log*
yarn-debug.log*
yarn-error.log*

# Environment variables
.env

# Uploads
uploads/
temp/

# Logs
logs/
*.log

# Runtime data
pids
*.pid
*.seed
*.pid.lock

# Coverage directory used by tools like istanbul
coverage/

# IDE
.vscode/
.idea/
*.swp
*.swo

# OS generated files
.DS_Store
.DS_Store?
._*
.Spotlight-V100
.Trashes
ehthumbs.db
Thumbs.db

# Build outputs
dist/
build/
`;

if (!fs.existsSync('.gitignore')) {
    fs.writeFileSync('.gitignore', gitignoreContent);
    console.log('📄 Created .gitignore file');
}

console.log('\n🎉 Setup completed successfully!');
console.log('\n📋 Next steps:');
console.log('1. Update .env file with your API keys');
console.log('2. Install dependencies: npm install');
console.log('3. Start development server: npm run dev');
console.log('4. Visit http://localhost:3000/health to verify setup');

console.log('\n🔑 Required API Keys:');
console.log('- ElevenLabs API Key: https://elevenlabs.io/');
console.log('- Gemini AI API Key: https://makersuite.google.com/app/apikey');

console.log('\n📖 API Endpoints:');
console.log('- POST /api/generate - Generate TTS and images');
console.log('- GET /api/content - List all generated content');
console.log('- GET /api/content/:id - Get specific content');
console.log('- DELETE /api/content/:id - Delete content');
console.log('- GET /api/voices - Get available voices');
console.log('- GET /api/search?q=query - Search content');
console.log('- GET /health - Health check');