 
        // --- Universal Helpers & Navigation ---
        let pcmToWav, base64ToArrayBuffer;

        document.addEventListener('DOMContentLoaded', () => {
            const navLinks = document.querySelectorAll('.nav-link');
            const views = document.querySelectorAll('.view-container');
            showView('story-generator-view'); // Set initial view
            navLinks.forEach(link => {
                link.addEventListener('click', (e) => {
                    e.preventDefault();
                    const viewId = link.getAttribute('data-view');
                    showView(viewId);
                    navLinks.forEach(nav => {
                        nav.classList.remove('text-white', 'bg-blue-600');
                        nav.classList.add('text-gray-300', 'hover:text-white');
                    });
                    link.classList.add('text-white', 'bg-blue-600');
                    link.classList.remove('text-gray-300', 'hover:text-white');
                });
            });
            function showView(viewId) {
                views.forEach(view => {
                    if (view.id === viewId) {
                        view.classList.remove('hidden');
                    } else {
                        view.classList.add('hidden');
                    }
                });
            }
        });
        
        async function callGeminiAPI(systemPrompt, userQuery) {
            const apiKey = "AIzaSyDmbkJwjZUls7x-DzbTkkWfSal9S5eqhK0"; 
            const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;
            const payload = {
                contents: [{ parts: [{ text: userQuery }] }],
                systemInstruction: systemPrompt ? { parts: [{ text: systemPrompt }] } : undefined,
            };
            const response = await fetch(apiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (!response.ok) throw new Error(`API request failed with status ${response.status}`);
            const result = await response.json();
            const text = result.candidates?.[0]?.content?.parts?.[0]?.text;
            if (!text) throw new Error("No content received from AI.");
            return text;
        }

        base64ToArrayBuffer = function(base64) {
            const binaryString = atob(base64);
            const len = binaryString.length;
            const bytes = new Uint8Array(len);
            for (let i = 0; i < len; i++) {
                bytes[i] = binaryString.charCodeAt(i);
            }
            return bytes.buffer;
        };

        pcmToWav = function(pcmData, sampleRate) {
            const numFrames = pcmData.length;
            const numChannels = 1;
            const bitsPerSample = 16;
            const dataSize = numFrames * (bitsPerSample / 8);
            const buffer = new ArrayBuffer(44 + dataSize);
            const view = new DataView(buffer);

            let offset = 0;

            function writeString(str) {
                for (let i = 0; i < str.length; i++) {
                    view.setUint8(offset++, str.charCodeAt(i));
                }
            }
            
            /* RIFF header */
            writeString('RIFF');
            view.setUint32(offset, 36 + dataSize, true); offset += 4;
            writeString('WAVE');

            /* fmt chunk */
            writeString('fmt ');
            view.setUint32(offset, 16, true); offset += 4; // chunk length
            view.setUint16(offset, 1, true); offset += 2; // sample format (raw)
            view.setUint16(offset, numChannels, true); offset += 2;
            view.setUint32(offset, sampleRate, true); offset += 4;
            view.setUint32(offset, sampleRate * numChannels * (bitsPerSample / 8), true); offset += 4; // byte rate
            view.setUint16(offset, numChannels * (bitsPerSample / 8), true); offset += 2; // block align
            view.setUint16(offset, bitsPerSample, true); offset += 2;

            /* data chunk */
            writeString('data');
            view.setUint32(offset, dataSize, true); offset += 4;

            /* write the PCM samples */
            for (let i = 0; i < pcmData.length; i++) {
                view.setInt16(offset, pcmData[i], true);
                offset += 2;
            }

            return new Blob([view], { type: 'audio/wav' });
        };


        // --- Story Generator Logic ---
        (function() {
            const generateBtn = document.getElementById('generateBtn');
            const genreSelect = document.getElementById('genre');
            const audienceSelect = document.getElementById('audience');
            const ideaInput = document.getElementById('idea');
            const languageSelect = document.getElementById('language');
            
            const loaderContainer = document.getElementById('loaderContainer');
            const placeholder = document.getElementById('placeholder');
            const storyOutput = document.getElementById('storyOutput');
            const errorOutput = document.getElementById('errorOutput');

            const actionsContainer = document.getElementById('actionsContainer');
            const downloadBtn = document.getElementById('downloadBtn');
            const copyBtn = document.getElementById('copyBtn');
            const imagePromptBtn = document.getElementById('imagePromptBtn');
            const videoPromptBtn = document.getElementById('videoPromptBtn');
            const audioPromptBtn = document.getElementById('audioPromptBtn');

            const promptResultContainer = document.getElementById('promptResultContainer');
            const promptLoaderContainer = document.getElementById('promptLoaderContainer');
            const promptOutput = document.getElementById('promptOutput');
            const promptErrorOutput = document.getElementById('promptErrorOutput');

            let rawStoryText = '';

            generateBtn.addEventListener('click', generateStory);
            downloadBtn.addEventListener('click', downloadStory);
            copyBtn.addEventListener('click', copyStory);
            imagePromptBtn.addEventListener('click', () => generateMediaPrompt('image'));
            videoPromptBtn.addEventListener('click', () => generateMediaPrompt('video'));
            audioPromptBtn.addEventListener('click', () => generateMediaPrompt('audio'));

            async function generateStory() {
                const idea = ideaInput.value.trim();
                if (!idea) {
                    alert('សូមបញ្ចូលគំនិត ឬតួអង្គរបស់អ្នក!');
                    return;
                }
                errorOutput.classList.add('hidden');
                actionsContainer.classList.add('hidden');
                promptResultContainer.classList.add('hidden');
                loaderContainer.classList.remove('hidden');
                generateBtn.disabled = true;
                generateBtn.textContent = 'កំពុងបង្កើត...';
                rawStoryText = '';

                const systemPrompt = `You are a creative writer specializing in creating concepts for animated series.
Generate a story idea based on the user's request.
Your response must be entirely in the user-selected language: ${languageSelect.value}.
Please structure your response into exactly 5 parts using markdown for bold headings. The 5 parts are:
1.  **Title (ចំណងជើង):** Create a compelling title.
2.  **Logline (សង្ខេបខ្លី):** A single, catchy sentence that sums up the story.
3.  **Main Characters (តួអង្គសំខាន់):** Briefly describe 1-3 main characters, including their key traits and motivations.
4.  **Setting (ទីកន្លែង):** Describe the world or primary location where the story takes place.
5.  **Full Story (សាច់រឿងពេញ):** Write a complete short story based on the idea, including a beginning, middle, and end. The story should be suitable for the target audience.`;
                
                const userQuery = `Animation Story Idea:\n- Genre: ${genreSelect.value}\n- Target Audience: ${audienceSelect.value}\n- Core Idea: ${idea}`;
                
                try {
                    const text = await callGeminiAPI(systemPrompt, userQuery);
                    rawStoryText = text;
                    const formattedText = text.replace(/\*\*(.*?)\*\*/g, '<h3 class="text-xl font-bold text-blue-400 mt-4 first:mt-0">$1</h3>').replace(/\n/g, '<br>');
                    placeholder.classList.add('hidden');
                    storyOutput.innerHTML = formattedText;
                    storyOutput.classList.remove('hidden');
                    actionsContainer.classList.remove('hidden');
                } catch (error) {
                    console.error("Error generating story:", error);
                    placeholder.classList.add('hidden');
                    storyOutput.classList.add('hidden');
                    errorOutput.textContent = 'មានបញ្ហាក្នុងការបង្កើតរឿង។ សូមព្យាយាមម្តងទៀត។';
                    errorOutput.classList.remove('hidden');
                } finally {
                    loaderContainer.classList.add('hidden');
                    generateBtn.disabled = false;
                    generateBtn.innerHTML = '✨ បង្កើតរឿង';
                }
            }
            
            async function generateMediaPrompt(type) {
                if (!rawStoryText) return;
                promptResultContainer.classList.remove('hidden');
                promptErrorOutput.classList.add('hidden');
                promptOutput.innerHTML = '';
                promptLoaderContainer.classList.remove('hidden');
                imagePromptBtn.disabled = true;
                videoPromptBtn.disabled = true;
                audioPromptBtn.disabled = true;
                let systemPrompt, title, userQuery;
                const baseInstruction = `Based on the provided story synopsis, create 5 distinct, effective prompts in English. Please number your response from 1 to 5. Each prompt must be on a new line.`;
                const characterConsistency = `\n\n**Crucial Instruction:** Ensure all prompts describe the main characters with consistent physical features (e.g., same hair color, clothing style, eye color) so they appear as the same person/character.`;
                switch (type) {
                    case 'image':
                        title = '🖼️ ជ្រើសរើស Image Prompt:';
                        systemPrompt = `You are a professional prompt engineer for AI image generation models. The prompts should be descriptive, capturing the mood, different scenes, setting, and a consistent art style.` + characterConsistency;
                        break;
                    case 'video':
                        title = '🎬 ជ្រើសរើស Video Prompt:';
                        systemPrompt = `You are a professional prompt engineer for AI video generation models. The prompts should be descriptive, capturing the mood, character actions, camera angles, setting, and a consistent art style.` + characterConsistency;
                        break;
                    case 'audio':
                        title = '🎵 ជ្រើសរើសសំឡេងបរិយាកាស:';
                        systemPrompt = `You are a professional sound designer creating prompts for an AI audio generation model. Your focus is strictly on background audio, ambient sounds, and musical scores. Do NOT include dialogue or voice descriptions. Each prompt should describe the atmosphere, mood, and specific sound effects for different scenes in the story (e.g., "gentle forest sounds with chirping birds and a mysterious, slow-paced flute melody", "tense, fast-paced electronic music with the sound of roaring spaceship engines").`;
                        break;
                }
                systemPrompt += "\n\n" + baseInstruction;
                userQuery = `Here is the story synopsis:\n\n"${rawStoryText}"\n\nPlease generate 5 distinct ${type} prompts based on this story, following all instructions.`;
                try {
                    const text = await callGeminiAPI(systemPrompt, userQuery);
                    promptOutput.innerHTML = `<strong class="text-lg text-gray-100">${title}</strong>`;
                    const prompts = text.split('\n').filter(p => p.trim().match(/^\d+\.\s/));
                    if (prompts.length === 0 && text.trim().length > 0) {
                        text.split('\n').filter(p => p.trim().length > 0).forEach(p => prompts.push(p));
                    }
                    prompts.forEach(prompt => {
                        const cleanPrompt = prompt.replace(/^\d+\.\s*/, '');
                        const promptContainer = document.createElement('div');
                        promptContainer.className = 'mt-2 p-3 bg-gray-700 rounded-lg flex items-center justify-between gap-4';
                        const promptText = document.createElement('p');
                        promptText.className = 'text-sm flex-grow';
                        promptText.textContent = cleanPrompt;
                        const copyPromptBtn = document.createElement('button');
                        copyPromptBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" class="bi bi-clipboard" viewBox="0 0 16 16"><path d="M4 1.5H3a2 2 0 0 0-2 2V14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V3.5a2 2 0 0 0-2-2h-1v1h1a1 1 0 0 1 1 1V14a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3.5a1 1 0 0 1 1-1h1v-1z"/><path d="M9.5 1a.5.5 0 0 1 .5.5v1a.5.5 0 0 1-.5.5h-3a.5.5 0 0 1-.5-.5v-1a.5.5 0 0 1 .5-.5h3zm-3-1A1.5 1.5 0 0 0 5 1.5v1A1.5 1.5 0 0 0 6.5 4h3A1.5 1.5 0 0 0 11 2.5v-1A1.5 1.5 0 0 0 9.5 0h-3z"/></svg>`;
                        copyPromptBtn.className = 'flex-shrink-0 p-2 bg-blue-600 hover:bg-blue-700 rounded-lg text-white transition-colors';
                        copyPromptBtn.title = 'ចម្លង Prompt';
                        copyPromptBtn.onclick = () => copyPromptText(cleanPrompt, copyPromptBtn);
                        promptContainer.appendChild(promptText);
                        promptContainer.appendChild(copyPromptBtn);
                        promptOutput.appendChild(promptContainer);
                    });
                } catch(error) {
                    console.error(`Error generating ${type} prompt:`, error);
                    promptErrorOutput.textContent = `មានបញ្ហាក្នុងការបង្កើត ${type} prompt។`;
                    promptErrorOutput.classList.remove('hidden');
                } finally {
                    promptLoaderContainer.classList.add('hidden');
                    imagePromptBtn.disabled = false;
                    videoPromptBtn.disabled = false;
                    audioPromptBtn.disabled = false;
                }
            }
            function downloadStory() {
                if (!rawStoryText) return;
                const plainText = rawStoryText.replace(/\*\*(.*?)\*\*/g, '$1\n\n').replace(/\n/g, '\r\n');
                const blob = new Blob([plainText], { type: 'text/plain;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'ai_story_idea.txt';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
            }
            function copyStory() {
                if (!rawStoryText) return;
                const plainText = rawStoryText.replace(/\*\*(.*?)\*\*/g, '$1\n').replace(/\n/g, '\r\n');
                const textArea = document.createElement("textarea");
                textArea.value = plainText;
                textArea.style.position = "fixed"; 
                textArea.style.top = "-9999px";
                document.body.appendChild(textArea);
                textArea.select();
                document.execCommand("copy");
                document.body.removeChild(textArea);
                const originalHTML = copyBtn.innerHTML;
                copyBtn.textContent = 'បានចម្លង!';
                copyBtn.disabled = true;
                setTimeout(() => {
                    copyBtn.innerHTML = originalHTML;
                    copyBtn.disabled = false;
                }, 2000);
            }
            function copyPromptText(text, button) {
                const textArea = document.createElement("textarea");
                textArea.value = text;
                textArea.style.position = "fixed";
                textArea.style.top = "-9999px";
                document.body.appendChild(textArea);
                textArea.select();
                document.execCommand("copy");
                document.body.removeChild(textArea);
                if (button) {
                    const originalContent = button.innerHTML;
                    button.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" class="bi bi-check-lg" viewBox="0 0 16 16"><path d="M12.736 3.97a.733.733 0 0 1 1.047 0c.286.289.29.756.01 1.05L7.88 12.01a.733.733 0 0 1-1.065.02L3.217 8.384a.757.757 0 0 1 0-1.06.733.733 0 0 1 1.047 0l3.052 3.093 5.4-6.425a.247.247 0 0 1 .02-.022z"/></svg>`;
                    button.classList.remove('bg-blue-600', 'hover:bg-blue-700');
                    button.classList.add('bg-green-600');
                    button.disabled = true;
                    setTimeout(() => {
                        button.innerHTML = originalContent;
                        button.disabled = false;
                        button.classList.remove('bg-green-600');
                        button.classList.add('bg-blue-600', 'hover:bg-blue-700');
                    }, 2000);
                }
            }
        })();

        // --- Text-to-Speech (TTS) Logic ---
        (function() {
            const generateBtn = document.getElementById('generateBtnTTS');
            const loader = document.getElementById('ttsLoader');
            const audioPlayer = document.getElementById('audioPlayer');
            const textInput = document.getElementById('textInputTTS');
            const txtUpload = document.getElementById('txtUpload');
            const srtUpload = document.getElementById('srtUpload');
            const emotionSelect = document.getElementById('emotionSelectTTS');
            const voiceSelect = document.getElementById('voiceSelect');
            const placeholder = document.getElementById('ttsPlaceholder');
            const errorOutput = document.getElementById('ttsError');
            function handleFileUpload(event, isSrt) {
                const file = event.target.files[0]; if (!file) return;
                const reader = new FileReader();
                reader.onload = (e) => {
                    let content = e.target.result;
                    if (isSrt) content = content.split('\n').filter(line => line.trim() !== '' && !/^\d+$/.test(line) && !/-->/.test(line)).join(' ');
                    textInput.value = content;
                };
                reader.readAsText(file);
            }
            txtUpload.addEventListener('change', (e) => handleFileUpload(e, false));
            srtUpload.addEventListener('change', (e) => handleFileUpload(e, true));
            generateBtn.addEventListener('click', async () => {
                const textToConvert = textInput.value.trim();
                const voiceName = voiceSelect.value;
                const emotion = emotionSelect.value;
                if (!textToConvert || !voiceName) {
                    errorOutput.textContent = 'សូមបញ្ចូលអត្ថបទ និងជ្រើសរើសសម្លេង។';
                    errorOutput.classList.remove('hidden');
                    placeholder.classList.add('hidden');
                    return;
                }
                loader.classList.remove('hidden');
                placeholder.classList.add('hidden');
                errorOutput.classList.add('hidden');
                audioPlayer.classList.add('hidden');
                audioPlayer.src = '';
                generateBtn.disabled = true;
                try {
                    const emotionMap = {'friendly': 'in a friendly tone', 'excited': 'excitedly', 'calm': 'calmly', 'joyful': 'joyfully', 'sad': 'sadly', 'serious': 'seriously', 'kid': 'in a cute, child-like voice'};
                    let userPrompt = textToConvert;
                    if (emotion !== 'normal' && emotionMap[emotion]) {
                        userPrompt = `Say ${emotionMap[emotion]}: ${textToConvert}`;
                    }
                    const apiKey = "AIzaSyDmbkJwjZUls7x-DzbTkkWfSal9S5eqhK0";
                    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${apiKey}`;
                    const payload = { contents: [{ parts: [{ text: userPrompt }] }], generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceName }}}}, model: "gemini-2.5-flash-preview-tts"};
                    const response = await fetch(apiUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
                    if (!response.ok) { const errorData = await response.json(); throw new Error(`API Error: ${response.status} - ${errorData.error.message}`); }
                    const result = await response.json();
                    const part = result?.candidates?.[0]?.content?.parts?.[0];
                    const audioData = part?.inlineData?.data;
                    const mimeType = part?.inlineData?.mimeType;
                    if (audioData && mimeType && mimeType.startsWith("audio/")) {
                        const sampleRate = parseInt(mimeType.match(/rate=(\d+)/)[1], 10);
                        const pcmData = base64ToArrayBuffer(audioData);
                        const pcm16 = new Int16Array(pcmData);
                        const wavBlob = pcmToWav(pcm16, sampleRate);
                        const audioUrl = URL.createObjectURL(wavBlob);
                        audioPlayer.src = audioUrl;
                        audioPlayer.classList.remove('hidden');
                    } else { throw new Error("ការឆ្លើយតបរបស់ API មិនមានទិន្នន័យសំឡេងត្រឹមត្រូវទេ។"); }
                } catch (error) {
                    console.error('Error generating audio:', error);
                    errorOutput.textContent = 'មានកំហុសពេលកំពុងបង្កើតសំឡេង។';
                    errorOutput.classList.remove('hidden');
                } finally {
                    loader.classList.add('hidden');
                    generateBtn.disabled = false;
                }
            });
        })();
     