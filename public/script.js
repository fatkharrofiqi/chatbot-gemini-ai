document.addEventListener('DOMContentLoaded', () => {
    const chatForm = document.getElementById('chat-form');
    const userInput = document.getElementById('user-input');
    const chatBox = document.getElementById('chat-box');
    const TYPING_SPEED = 10; // ms per character

    if (!chatForm || !userInput || !chatBox) {
        console.error('Error: One or more required HTML elements (chat-form, user-input, chat-box) were not found.');
        return;
    }

    // Typing effect helper with live markdown rendering
    function createTypingEffect(element) {
        let queue = [];
        let isTyping = false;
        let displayedText = '';

        async function processQueue() {
            if (isTyping || queue.length === 0) return;
            isTyping = true;

            while (queue.length > 0) {
                const char = queue.shift();
                displayedText += char;
                element.innerHTML = marked.parse(displayedText);
                scrollToBottom();
                await new Promise(resolve => setTimeout(resolve, TYPING_SPEED));
            }

            isTyping = false;
        }

        return {
            addText(text) {
                for (const char of text) {
                    queue.push(char);
                }
                processQueue();
            },
            clear() {
                queue = [];
                displayedText = '';
                element.innerHTML = '';
            },
            getDisplayedText() {
                return displayedText;
            },
            async waitForComplete() {
                while (queue.length > 0 || isTyping) {
                    await new Promise(resolve => setTimeout(resolve, 50));
                }
            }
        };
    }

    chatForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const userMessage = userInput.value.trim();
        if (userMessage === '') return;

        appendMessage(userMessage, 'user');
        userInput.value = '';
        scrollToBottom();

        const botMessageElement = appendMessage('Thinking', 'bot');
        botMessageElement.classList.add('thinking');
        scrollToBottom();

        const typer = createTypingEffect(botMessageElement);
        
        try {
            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    conversation: [{ role: 'user', text: userMessage }],
                }),
            });

            if (!response.ok) {
                throw new Error(`Server responded with status: ${response.status}`);
            }

            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';
            let hasResponse = false;

            let streamDone = false;
            while (!streamDone) {
                const { done, value } = await reader.read();
                
                if (done) break;
                
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop() || '';
                
                for (const line of lines) {
                    if (line.trim() === '') continue;
                    
                    if (line.startsWith('data: ')) {
                        const data = line.slice(6);
                        
                        if (data === '[DONE]') {
                            streamDone = true;
                            break;
                        }
                        
                        try {
                            const parsed = JSON.parse(data);
                            if (parsed.text) {
                                if (!hasResponse) {
                                    botMessageElement.classList.remove('thinking');
                                    typer.clear();
                                }
                                hasResponse = true;
                                typer.addText(parsed.text);
                            } else if (parsed.error) {
                                throw new Error(parsed.error);
                            }
                        } catch (e) {
                            console.error('Error parsing stream data:', e);
                        }
                    }
                }
            }

            // Process remaining buffer
            if (buffer.trim() && buffer.startsWith('data: ')) {
                const data = buffer.slice(6);
                if (data !== '[DONE]') {
                    try {
                        const parsed = JSON.parse(data);
                        if (parsed.text) {
                            if (!hasResponse) {
                                botMessageElement.classList.remove('thinking');
                                typer.clear();
                            }
                            hasResponse = true;
                            typer.addText(parsed.text);
                        }
                    } catch (e) {}
                }
            }

            // Wait for typing to complete
            await typer.waitForComplete();

            if (!hasResponse) {
                botMessageElement.textContent = 'Sorry, no response received.';
            }

        } catch (error) {
            console.error('Failed to get response from server:', error);
            botMessageElement.textContent = 'Failed to get response from server.';
        } finally {
            botMessageElement.classList.remove('thinking');
            scrollToBottom();
        }
    });

    /**
     * Creates a new message element and appends it to the chat box.
     * @param {string} text - The content of the message.
     * @param {string} sender - The sender of the message, either 'user' or 'bot'.
     * @returns {HTMLElement} The newly created message element.
     */
    function appendMessage(text, sender) {
        const messageElement = document.createElement('div');
        // Add classes for styling based on whether the sender is the user or the bot.
        messageElement.classList.add('chat-message', `${sender}-message`);
        messageElement.textContent = text;
        chatBox.appendChild(messageElement);
        return messageElement;
    }

    /**
     * Scrolls the chat box down to the most recent message.
     */
    function scrollToBottom() {
        chatBox.scrollTop = chatBox.scrollHeight;
    }
});