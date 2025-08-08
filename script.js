
        // DOM Element References
        const chatForm = document.getElementById('chat-form');
        const messageInput = document.getElementById('message-input');
        const messagesArea = document.getElementById('messages-area');
        const sendButton = document.getElementById('send-button');
        const exportBtn = document.getElementById('export-btn');
        const clearBtn = document.getElementById('clear-btn');
        const loadingOverlay = document.getElementById('loading-overlay');
        const quickActionBtns = document.querySelectorAll('.quick-action-btn');

        // --- Chat History for API ---
        let chatHistory = [];
        let isProcessing = false;

        // --- Main Chat Logic ---

        /**
         * Handles form submission to send a message.
         * @param {Event} e - The submit event.
         */
        chatForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            await sendMessage();
        });

        /**
         * Handles quick action button clicks.
         */
        quickActionBtns.forEach(btn => {
            btn.addEventListener('click', async () => {
                const question = btn.dataset.question;
                if (question) {
                    messageInput.value = question;
                    await sendMessage();
                }
            });
        });

        /**
         * Handles export button click.
         */
        exportBtn.addEventListener('click', exportChat);

        /**
         * Handles clear chat button click.
         */
        clearBtn.addEventListener('click', clearChat);

        /**
         * Handles keyboard shortcuts.
         */
        document.addEventListener('keydown', (e) => {
            // Ctrl/Cmd + Enter to send message
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                sendMessage();
            }
            
            // Escape to clear input
            if (e.key === 'Escape') {
                messageInput.value = '';
                messageInput.focus();
            }
        });

        /**
         * Sends a message to the bot.
         */
        async function sendMessage() {
            const userInput = messageInput.value.trim();
            if (!userInput || isProcessing) return;

            isProcessing = true;
            
            // Display user's message
            addMessage(userInput, 'user');
            messageInput.value = '';
            
            // Add user message to history for context
            chatHistory.push({ role: "user", parts: [{ text: userInput }] });

            // Show loading indicator and disable input
            const loadingIndicatorId = `loading-${Date.now()}`;
            addMessage('...', 'bot', loadingIndicatorId);
            toggleInput(false);

            try {
                // Check if online
                if (!navigator.onLine) {
                    throw new Error('لا يوجد اتصال بالإنترنت');
                }

                // Get response from the bot
                const botResponse = await getBotResponse();
                
                // Update the loading indicator with the actual response
                updateMessage(loadingIndicatorId, botResponse);

                // Add bot response to history
                chatHistory.push({ role: "model", parts: [{ text: botResponse }] });

            } catch (error) {
                console.error("Error fetching bot response:", error);
                let errorMessage = "عذراً، حدث خطأ أثناء محاولة الحصول على إجابة. يرجى المحاولة مرة أخرى.";
                
                if (error.message === 'لا يوجد اتصال بالإنترنت') {
                    errorMessage = "لا يوجد اتصال بالإنترنت. يرجى التحقق من اتصالك والمحاولة مرة أخرى.";
                } else if (error.message.includes('API error: 429')) {
                    errorMessage = "تم تجاوز الحد المسموح للطلبات. يرجى الانتظار قليلاً والمحاولة مرة أخرى.";
                }
                
                updateMessage(loadingIndicatorId, errorMessage);
            } finally {
                // Re-enable input
                toggleInput(true);
                isProcessing = false;
            }
        }

        /**
         * Toggles the input field and send button's disabled state.
         * @param {boolean} enabled - Whether to enable or disable the input.
         */
        function toggleInput(enabled) {
            messageInput.disabled = !enabled;
            sendButton.disabled = !enabled;
            if (enabled) {
                messageInput.focus();
            }
        }

        /**
         * Creates and appends a message bubble to the chat area.
         * @param {string} text - The message content.
         * @param {'user' | 'bot'} sender - The sender of the message.
         * @param {string|null} id - An optional ID for the message element.
         */
        function addMessage(text, sender, id = null) {
            const messageWrapper = document.createElement('div');
            messageWrapper.className = `flex ${sender === 'user' ? 'justify-end' : 'justify-start'} message-enter`;

            const messageBubble = document.createElement('div');
            messageBubble.className = 'p-3 rounded-2xl max-w-lg md:max-w-xl shadow';
            if (id) {
                messageBubble.id = id;
            }

            if (sender === 'user') {
                messageBubble.classList.add('bg-yellow-500', 'text-black', 'rounded-br-none');
            } else {
                messageBubble.classList.add('bg-gray-700', 'text-white', 'rounded-bl-none');
            }
            
            // Loading animation for bot placeholder
            if (id && id.startsWith('loading')) {
                messageBubble.innerHTML = `
                    <div class="typing-indicator">
                        <div class="typing-dot"></div>
                        <div class="typing-dot"></div>
                        <div class="typing-dot"></div>
                    </div>
                `;
            } else {
                // Sanitize text before setting it as innerHTML to prevent XSS
                const sanitizedText = sanitizeText(text);
                messageBubble.innerHTML = sanitizedText.replace(/\n/g, '<br>');
            }

            messageWrapper.appendChild(messageBubble);
            messagesArea.appendChild(messageWrapper);
            scrollToBottom();
        }

        /**
         * Updates an existing message bubble, typically a loading indicator.
         * @param {string} id - The ID of the message element to update.
         * @param {string} newText - The new text content for the message.
         */
        function updateMessage(id, newText) {
            const messageBubble = document.getElementById(id);
            if (messageBubble) {
                // Sanitize and format text
                const sanitizedText = sanitizeText(newText);
                messageBubble.innerHTML = sanitizedText.replace(/\n/g, '<br>');
                messageBubble.classList.remove('animate-pulse');
            }
            scrollToBottom();
        }

        /**
         * Sanitizes text to prevent XSS attacks.
         * @param {string} text - The text to sanitize.
         * @returns {string} The sanitized text.
         */
        function sanitizeText(text) {
            return text
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;")
                .replace(/'/g, "&#x27;");
        }

        /**
         * Scrolls the messages area to the bottom.
         */
        function scrollToBottom() {
            messagesArea.scrollTop = messagesArea.scrollHeight;
        }

        /**
         * Fetches a response from the Gemini API.
         * Implements exponential backoff for retries.
         * @returns {Promise<string>} The bot's response text.
         */
        async function getBotResponse() {
            const payload = { contents: chatHistory };
            const apiKey = "AIzaSyC_W5O-gpB7vHIMUfoDJ8e511tr6ZXw_Sg";
            const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;
            
            let response;
            let retries = 3;
            let delay = 1000;

            while (retries > 0) {
                try {
                    response = await fetch(apiUrl, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(payload)
                    });

                    if (response.ok) {
                        const result = await response.json();
                        if (result.candidates && result.candidates[0].content && result.candidates[0].content.parts[0]) {
                            return result.candidates[0].content.parts[0].text;
                        } else {
                           throw new Error("Invalid response structure from API.");
                        }
                    } else if (response.status === 429) { // Throttling
                        console.warn(`API rate limit hit. Retrying in ${delay / 1000}s...`);
                        await new Promise(res => setTimeout(res, delay));
                        delay *= 2; // Exponential backoff
                        retries--;
                    } else {
                        throw new Error(`API error: ${response.status} ${response.statusText}`);
                    }
                } catch (error) {
                    console.error("Fetch attempt failed:", error);
                    retries--;
                    if (retries === 0) throw error; // Rethrow after last attempt
                    await new Promise(res => setTimeout(res, delay));
                    delay *= 2;
                }
            }
            throw new Error("Failed to get a response from the API after multiple retries.");
        }

        /**
         * Exports the chat conversation to a text file.
         */
        function exportChat() {
            if (chatHistory.length === 0) {
                showNotification('لا توجد محادثة للتصدير', 'warning');
                return;
            }

            let exportText = 'محادثة خبير قوانين كرة القدم 2025/2026\n';
            exportText += '='.repeat(50) + '\n\n';
            exportText += `تاريخ التصدير: ${new Date().toLocaleDateString('ar-SA')}\n\n`;

            // Skip the first two messages (system prompt)
            for (let i = 2; i < chatHistory.length; i++) {
                const message = chatHistory[i];
                const role = message.role === 'user' ? 'المستخدم' : 'الخبير';
                const text = message.parts[0].text;
                
                exportText += `[${role}]:\n${text}\n\n`;
            }

            // Create and download the file
            const blob = new Blob([exportText], { type: 'text/plain;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `محادثة_قوانين_كرة_القدم_${new Date().toISOString().split('T')[0]}.txt`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            showNotification('تم تصدير المحادثة بنجاح', 'success');
        }

        /**
         * Clears the chat conversation.
         */
        function clearChat() {
            if (chatHistory.length <= 2) { // Only system messages
                showNotification('المحادثة فارغة بالفعل', 'info');
                return;
            }

            if (confirm('هل أنت متأكد من رغبتك في مسح المحادثة؟')) {
                // Clear messages from UI
                messagesArea.innerHTML = '';
                
                // Reset chat history to only system messages
                chatHistory = chatHistory.slice(0, 2);
                
                // Add welcome message back
                addMessage("تم مسح المحادثة. كيف يمكنني مساعدتك اليوم؟", 'bot');
                
                showNotification('تم مسح المحادثة بنجاح', 'success');
            }
        }

        /**
         * Shows a notification message.
         * @param {string} message - The notification message.
         * @param {string} type - The type of notification ('success', 'error', 'warning', 'info').
         */
        function showNotification(message, type = 'info') {
            // Remove existing notifications
            const existingNotifications = document.querySelectorAll('.notification');
            existingNotifications.forEach(notification => notification.remove());

            const notification = document.createElement('div');
            notification.className = `notification fixed top-4 right-4 z-50 p-4 rounded-lg shadow-lg max-w-sm transform transition-all duration-300 translate-x-full`;
            
            // Set background color based on type
            const bgColors = {
                success: 'bg-green-500',
                error: 'bg-red-500',
                warning: 'bg-yellow-500',
                info: 'bg-blue-500'
            };
            
            notification.classList.add(bgColors[type] || bgColors.info);
            notification.textContent = message;
            
            document.body.appendChild(notification);
            
            // Animate in
            setTimeout(() => {
                notification.classList.remove('translate-x-full');
            }, 100);
            
            // Auto remove after 3 seconds
            setTimeout(() => {
                notification.classList.add('translate-x-full');
                setTimeout(() => {
                    if (notification.parentNode) {
                        notification.parentNode.removeChild(notification);
                    }
                }, 300);
            }, 3000);
        }

        /**
         * Shows the loading overlay.
         */
        function showLoading() {
            loadingOverlay.classList.remove('hidden');
        }

        /**
         * Hides the loading overlay.
         */
        function hideLoading() {
            loadingOverlay.classList.add('hidden');
        }

        /**
         * Initializes the chat with a welcome message and system prompt.
         */
        function initializeChat() {
            const systemPrompt = `
                أنت مساعد ذكاء اصطناعي خبير ومتخصص بشكل حصري في قوانين لعبة كرة القدم الصادرة عن مجلس الاتحاد الدولي لكرة القدم (IFAB) لعام 2025/2026.
                مهمتك هي الإجابة على أسئلة المستخدمين باللغة العربية بوضوح ودقة واحترافية.
                عند الإجابة، اذكر رقم القانون أو المادة ذات الصلة إن أمكن لزيادة الموثوقية.
                تجنب الإجابة على أي سؤال لا يتعلق بقوانين كرة القدم. إذا سُئلت عن موضوع آخر، أجب بلطف أنك متخصص فقط في قوانين اللعبة.
                اجعل إجاباتك منظمة وسهلة الفهم.
            `;
            const welcomeMessage = "أهلاً بك! أنا مساعدك الخبير في قوانين كرة القدم لموسم 2025/2026. كيف يمكنني مساعدتك اليوم؟";

            // Initialize chat history with system prompt
            chatHistory.push(
                { role: "user", parts: [{ text: systemPrompt }] },
                { role: "model", parts: [{ text: "نعم، فهمت. أنا جاهز لمساعدة المستخدمين في كل ما يتعلق بقوانين كرة القدم." }] }
            );
            
            addMessage(welcomeMessage, 'bot');
            toggleInput(true);
        }

        // --- Start the application ---
        window.onload = initializeChat;

  