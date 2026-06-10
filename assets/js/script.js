// ============================================
// CLOUDINARY CONFIGURATION
// ============================================

const CLOUDINARY_CONFIG = {
    cloudName: 'dwyquqxdc',
    uploadPreset: 'sayhi_uploads'
};

// ============================================
// FIREBASE & SUPABASE CONFIGURATION
// ============================================

const firebaseConfig = {
    apiKey: "AIzaSyBRdfIs1_nzLAy6JEYBmr-Q-eWYSmHCCwo",
    authDomain: "sayhi2-86257.firebaseapp.com",
    projectId: "sayhi2-86257",
    storageBucket: "sayhi2-86257.firebasestorage.app",
    messagingSenderId: "356261304594",
    appId: "1:356261304594:web:df7ce4fb5ee63e9654bbcb"
};

const SUPABASE_URL = 'https://zeadxfqekincpxukyycy.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InplYWR4ZnFla2luY3B4dWt5eWN5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgzMDgyNDIsImV4cCI6MjA5Mzg4NDI0Mn0.0Mii_kv3lP5NLtw2zTX-DN7Ic-NlNaQ_v_JaVHrt7do';

// Initialize Firebase
firebase.initializeApp(firebaseConfig);
const firebaseAuth = firebase.auth();

// Initialize Supabase
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ============================================
// APP STATE
// ============================================

let currentUser = null;
let currentChat = null;
let messageSubscription = null;

// Upload variables
let currentUploadFile = null;
let currentUploadXHR = null;

// ============================================
// UPLOAD TO CLOUDINARY
// ============================================

async function uploadToCloudinary(file, onProgress) {
    return new Promise((resolve, reject) => {
        const folder = `chat_uploads/${Date.now()}`;
        const formData = new FormData();
        formData.append('file', file);
        formData.append('upload_preset', CLOUDINARY_CONFIG.uploadPreset);
        formData.append('folder', folder);
        
        // Determine resource type
        let resourceType = 'auto';
        if (file.type.startsWith('image/')) {
            resourceType = 'image';
        } else if (file.type.startsWith('video/')) {
            resourceType = 'video';
        } else {
            resourceType = 'raw';
        }
        
        const uploadUrl = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CONFIG.cloudName}/${resourceType}/upload`;
        
        currentUploadXHR = new XMLHttpRequest();
        currentUploadXHR.open('POST', uploadUrl);
        
        if (onProgress) {
            currentUploadXHR.upload.addEventListener('progress', (e) => {
                if (e.lengthComputable) {
                    onProgress(Math.round((e.loaded / e.total) * 100));
                }
            });
        }
        
        currentUploadXHR.onload = () => {
            if (currentUploadXHR.status === 200) {
                const data = JSON.parse(currentUploadXHR.responseText);
                currentUploadXHR = null;
                
                // Create download URL with fl_attachment flag to force download
                let downloadUrl = data.secure_url;
                
                // For non-image files, add fl_attachment to force download
                if (!file.type.startsWith('image/')) {
                    // Extract public ID and add fl_attachment
                    const publicId = data.public_id;
                    downloadUrl = `https://res.cloudinary.com/${CLOUDINARY_CONFIG.cloudName}/${data.resource_type}/upload/fl_attachment/${publicId}`;
                }
                
                resolve({
                    success: true,
                    url: downloadUrl,
                    originalUrl: data.secure_url,
                    publicId: data.public_id,
                    resourceType: data.resource_type
                });
            } else {
                reject(new Error('Upload failed'));
            }
        };
        
        currentUploadXHR.onerror = () => {
            currentUploadXHR = null;
            reject(new Error('Network error'));
        };
        
        currentUploadXHR.send(formData);
    });
}

// ============================================
// UPLOAD POPUP
// ============================================

function showUploadPopup(file) {
    currentUploadFile = file;
    
    let fileIcon = '📄';
    const ext = file.name.split('.').pop().toLowerCase();
    if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) fileIcon = '🖼️';
    else if (['mp4', 'webm', 'avi', 'mov'].includes(ext)) fileIcon = '🎬';
    else if (['mp3', 'wav', 'ogg'].includes(ext)) fileIcon = '🎵';
    else if (ext === 'pdf') fileIcon = '📕';
    else if (['doc', 'docx'].includes(ext)) fileIcon = '📘';
    else if (['xls', 'xlsx'].includes(ext)) fileIcon = '📗';
    else if (ext === 'zip' || ext === 'rar') fileIcon = '🗜️';
    
    const modalHTML = `
        <div class="upload-popup-overlay" id="uploadPopup">
            <div class="upload-popup">
                <div class="upload-popup-header">
                    <div style="font-size: 2rem;">📎</div>
                    <h3>Send Document</h3>
                    <p>${escapeHtml(file.name.length > 35 ? file.name.substring(0, 35) + '...' : file.name)}</p>
                </div>
                <div class="upload-popup-body">
                    <div class="file-preview">
                        <div class="file-preview-icon">${fileIcon}</div>
                        <div class="file-preview-name">${escapeHtml(file.name)}</div>
                        <div class="file-preview-size">${formatFileSize(file.size)}</div>
                    </div>
                    <div class="upload-progress" id="uploadProgress">
                        <div class="upload-progress-bar" id="uploadProgressBar"></div>
                        <div class="upload-progress-text" id="uploadProgressText"></div>
                    </div>
                </div>
                <div class="upload-popup-footer">
                    <button class="upload-btn upload-btn-secondary" id="cancelUploadBtn">Cancel</button>
                    <button class="upload-btn upload-btn-primary" id="sendUploadBtn">Send</button>
                </div>
            </div>
        </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modalHTML);
    
    document.getElementById('sendUploadBtn').onclick = () => startFileUpload();
    document.getElementById('cancelUploadBtn').onclick = () => closeUploadPopup();
    document.getElementById('uploadPopup').onclick = (e) => {
        if (e.target === e.currentTarget) closeUploadPopup();
    };
}

function updateUploadProgress(percent) {
    const progressBar = document.getElementById('uploadProgressBar');
    const progressText = document.getElementById('uploadProgressText');
    
    if (progressBar) progressBar.style.width = percent + '%';
    if (progressText) {
        if (percent < 100) {
            progressText.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Uploading ${percent}%...`;
        } else {
            progressText.innerHTML = `<i class="fas fa-check-circle"></i> Creating download link...`;
        }
    }
}

function closeUploadPopup() {
    const popup = document.getElementById('uploadPopup');
    if (popup) popup.remove();
    if (currentUploadXHR) currentUploadXHR.abort();
    currentUploadFile = null;
    document.getElementById('file-input').value = '';
}

async function startFileUpload() {
    if (!currentUploadFile || !currentChat) {
        closeUploadPopup();
        return;
    }
    
    const file = currentUploadFile;
    
    const progressDiv = document.getElementById('uploadProgress');
    const previewDiv = document.querySelector('.file-preview');
    if (progressDiv) progressDiv.style.display = 'block';
    if (previewDiv) previewDiv.style.opacity = '0.5';
    
    try {
        const result = await uploadToCloudinary(file, (percent) => {
            updateUploadProgress(percent);
        });
        
        if (!result.success) throw new Error('Upload failed');
        
        closeUploadPopup();
        
        // Put the download link in the message input box
        const messageInput = document.getElementById('message-input');
        if (messageInput) {
            messageInput.value = result.url;
            messageInput.focus();
            showToastMessage(`✅ File ready! Press Enter to send.`, 'success');
        }
        
    } catch (error) {
        console.error('Upload error:', error);
        closeUploadPopup();
        showToastMessage('Upload failed: ' + error.message, 'error');
    }
}

// ============================================
// DOWNLOAD FUNCTION - FORCES FILE DOWNLOAD
// ============================================

function downloadFile(url, fileName) {
    // Create download link
    const link = document.createElement('a');
    
    // Use the URL as-is (already has fl_attachment if from Cloudinary)
    let downloadUrl = url;
    
    // If it's a Cloudinary URL without fl_attachment, add it
    if (url.includes('res.cloudinary.com') && !url.includes('fl_attachment')) {
        // Extract the path and add fl_attachment
        const match = url.match(/\/upload\/(.+)$/);
        if (match) {
            downloadUrl = url.replace('/upload/', '/upload/fl_attachment/');
        }
    }
    
    link.href = downloadUrl;
    link.download = fileName || 'download';
    link.target = '_blank';
    
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    showToastMessage(`📥 Downloading: ${fileName}`, 'success');
}

// Make download function global
window.downloadFile = downloadFile;

// ============================================
// DISPLAY MESSAGE WITH DOWNLOAD BUTTON
// ============================================

function displayMessage(message) {
    const container = document.getElementById('chat-messages');
    if (!container) return;
    
    const isSent = message.sender_id === currentUser.id;
    const div = document.createElement('div');
    div.className = `message ${isSent ? 'sent' : 'received'}`;
    const time = new Date(message.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    
    let contentHTML = '';
    const textContent = message.content || '';
    
    // CHECK IF MESSAGE CONTAINS A CLOUDINARY LINK
    if (textContent.includes('res.cloudinary.com')) {
        // Extract filename from URL
        let fileName = textContent.split('/').pop();
        fileName = decodeURIComponent(fileName);
        fileName = fileName.split('?')[0];
        if (!fileName || fileName.length < 3) fileName = 'download';
        
        // Determine icon based on file extension
        let iconClass = 'fa-file-alt';
        const ext = fileName.split('.').pop().toLowerCase();
        if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)) iconClass = 'fa-file-image';
        else if (['mp4', 'webm', 'avi', 'mov'].includes(ext)) iconClass = 'fa-file-video';
        else if (['mp3', 'wav', 'ogg'].includes(ext)) iconClass = 'fa-file-audio';
        else if (ext === 'pdf') iconClass = 'fa-file-pdf';
        else if (['doc', 'docx'].includes(ext)) iconClass = 'fa-file-word';
        else if (['xls', 'xlsx'].includes(ext)) iconClass = 'fa-file-excel';
        else if (ext === 'zip' || ext === 'rar') iconClass = 'fa-file-archive';
        
        // Create DOWNLOAD BUTTON
        contentHTML = `
            <div class="file-attachment" onclick="downloadFile('${textContent}', '${escapeHtml(fileName)}')">
                <i class="fas ${iconClass} file-icon"></i>
                <div class="file-info">
                    <div class="file-name">📎 ${escapeHtml(fileName)}</div>
                </div>
                <div class="download-btn">
                    <i class="fas fa-download"></i> Download
                </div>
            </div>
        `;
    }
    // CHECK FOR REGULAR LINKS
    else if (textContent.match(/https?:\/\/[^\s]+/g)) {
        const url = textContent.match(/https?:\/\/[^\s]+/g)[0];
        contentHTML = `
            <div class="file-attachment" onclick="window.open('${url}', '_blank')">
                <i class="fas fa-link file-icon"></i>
                <div class="file-info">
                    <div class="file-name">🔗 Open Link</div>
                    <div class="file-size">${url.length > 40 ? url.substring(0, 40) + '...' : url}</div>
                </div>
                <div class="download-btn">
                    <i class="fas fa-external-link-alt"></i> Open
                </div>
            </div>
        `;
    }
    // CHECK FOR EMOJIS
    else if (isOnlyEmojis(textContent)) {
        const emojiCount = textContent.trim().length;
        let fontSize = '2.5rem';
        if (emojiCount === 1) fontSize = '3.5rem';
        else if (emojiCount === 2) fontSize = '3rem';
        contentHTML = `<div style="font-size:${fontSize};line-height:1.2;">${escapeHtml(textContent)}</div>`;
    }
    // NORMAL TEXT
    else {
        contentHTML = `<div class="message-content">${escapeHtml(textContent)}</div>`;
    }
    
    div.innerHTML = `${contentHTML}<div class="message-time">${time}</div>`;
    container.appendChild(div);
}

// ============================================
// HELPER FUNCTIONS
// ============================================

function formatFileSize(bytes) {
    if (!bytes || bytes === 0) return '';
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return Math.round(bytes / Math.pow(1024, i) * 10) / 10 + ' ' + sizes[i];
}

function isOnlyEmojis(text) {
    if (!text || text.trim().length === 0) return false;
    const emojiRegex = /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
    return emojiRegex.test(text) && text.replace(emojiRegex, '').trim().length === 0;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text || '';
    return div.innerHTML;
}

function showToastMessage(msg, type = 'success') {
    const existingToast = document.querySelector('.message-toast');
    if (existingToast) existingToast.remove();
    
    const toast = document.createElement('div');
    toast.className = `message-toast ${type}`;
    toast.innerHTML = type === 'success' ? `<i class="fas fa-check-circle"></i> ${msg}` : `<i class="fas fa-exclamation-circle"></i> ${msg}`;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2500);
}

// ============================================
// SEND MESSAGE
// ============================================

async function sendMessage() {
    const input = document.getElementById('message-input');
    const content = input?.value.trim();
    if (!content || !currentChat) return;
    
    try {
        await supabaseClient.from('messages').insert([{
            sender_id: currentUser.id,
            receiver_id: currentChat.partner.id,
            content: content,
            created_at: new Date().toISOString()
        }]);
        
        input.value = '';
        
        const { data: msgs } = await supabaseClient.from('messages').select('*')
            .or(`and(sender_id.eq.${currentUser.id},receiver_id.eq.${currentChat.partner.id}),and(sender_id.eq.${currentChat.partner.id},receiver_id.eq.${currentUser.id})`)
            .order('created_at');
        currentChat.messages = msgs || [];
        displayMessages();
        await loadChats();
    } catch (e) { 
        console.error('Send error:', e);
        showToastMessage('Send failed', 'error'); 
    }
}

// ============================================
// EMOJI PICKER
// ============================================

const allEmojis = [
    '😀', '😃', '😄', '😁', '😅', '😂', '🤣', '😊', '😇', '🙂', '🙃', '😉', '😌', '😍', '🥰', '😘', '😗', '😙', '😚', '😋', '😛', '😝', '😜', '🤪', '🤨', '🧐', '🤓', '😎', '🤩', '🥳', '😏', '😒', '😞', '😔', '😟', '😕', '🙁', '☹️', '😣', '😖', '😫', '😩', '🥺', '😢', '😭', '😤', '😠', '😡', '🤬', '🤯', '😳', '🥵', '🥶', '😱', '😨', '😰', '😥', '😓', '🤗', '🤔', '🤭', '🤫', '🤥', '😶', '😐', '😑', '😬', '🙄', '😯', '😦', '😧', '😮', '😲', '🥱', '😴', '🤤', '😪', '😵', '🤐', '🥴', '🤢', '🤮', '🤧', '😷', '🤒', '🤕', '🤑', '🤠', '😈', '👿', '👹', '👺', '🤡', '💩', '👻', '💀', '☠️', '👽', '🤖', '🎃', '😺', '😸', '😹', '😻', '😼', '😽', '🙀', '😿', '😾'
];

function renderEmojis() {
    const grid = document.getElementById('emoji-grid');
    if (!grid) return;
    grid.innerHTML = allEmojis.map(emoji => `<span class="emoji-item" data-emoji="${emoji}">${emoji}</span>`).join('');
    grid.querySelectorAll('.emoji-item').forEach(item => {
        item.addEventListener('click', () => {
            const input = document.getElementById('message-input');
            if (input) input.value += item.dataset.emoji;
            document.getElementById('emoji-picker').style.display = 'none';
            input?.focus();
        });
    });
}

// ============================================
// CHAT FUNCTIONS
// ============================================

async function loadChats() {
    if (!currentUser) return;
    const container = document.getElementById('chats-list');
    if (!container) return;
    
    try {
        const { data: messages } = await supabaseClient.from('messages').select('*')
            .or(`sender_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`)
            .order('created_at', { ascending: true });
        
        const partnerIds = new Set();
        (messages || []).forEach(m => {
            if (m.sender_id !== currentUser.id) partnerIds.add(m.sender_id);
            if (m.receiver_id !== currentUser.id) partnerIds.add(m.receiver_id);
        });
        
        if (partnerIds.size === 0) {
            container.innerHTML = '<div class="empty-state"><i class="fas fa-comment-dots"></i><h3>No Messages</h3><p>Start connecting with friends!</p></div>';
            return;
        }
        
        const { data: partners } = await supabaseClient.from('profiles').select('*').in('id', Array.from(partnerIds));
        
        const chats = Array.from(partnerIds).map(pid => {
            const partner = (partners || []).find(p => p.id === pid);
            const msgs = (messages || []).filter(m => (m.sender_id === currentUser.id && m.receiver_id === pid) || (m.sender_id === pid && m.receiver_id === currentUser.id));
            const last = msgs[msgs.length - 1];
            const unread = msgs.filter(m => m.receiver_id === currentUser.id && m.status !== 'read').length;
            return { partner, messages: msgs, last_message: last, unread_count: unread };
        }).sort((a, b) => (b.last_message ? new Date(b.last_message.created_at) : 0) - (a.last_message ? new Date(a.last_message.created_at) : 0));
        
        container.innerHTML = '';
        chats.forEach(chat => {
            const lastMsg = chat.last_message;
            const div = document.createElement('div');
            div.className = 'chat-item';
            div.innerHTML = `
                <div class="chat-avatar">
                    ${chat.partner?.name?.charAt(0) || '?'}
                    ${chat.partner?.is_online ? '<div class="online-indicator"></div>' : ''}
                </div>
                <div class="chat-info">
                    <div class="chat-header">
                        <div class="chat-name">${escapeHtml(chat.partner?.name || 'Unknown')}</div>
                        <div class="chat-time">${lastMsg ? formatTime(lastMsg.created_at) : ''}</div>
                    </div>
                    <div class="chat-last-message">
                        ${lastMsg ? (lastMsg.content || 'Say Hi! 👋').substring(0, 30) : 'Say Hi! 👋'}
                        ${chat.unread_count > 0 ? `<div class="unread-badge">${chat.unread_count}</div>` : ''}
                    </div>
                </div>
            `;
            div.addEventListener('click', () => openChat(chat));
            container.appendChild(div);
        });
    } catch (e) { console.error('Load chats error:', e); }
}

function formatTime(ts) {
    if (!ts) return '';
    const diff = Date.now() - new Date(ts).getTime();
    const m = Math.floor(diff / 60000);
    const h = Math.floor(diff / 3600000);
    const d = Math.floor(diff / 86400000);
    if (m < 1) return 'now';
    if (m < 60) return `${m}m`;
    if (h < 24) return `${h}h`;
    if (d < 7) return `${d}d`;
    return new Date(ts).toLocaleDateString();
}

async function openChat(chat) {
    currentChat = chat;
    document.getElementById('chat-with-name').textContent = chat.partner?.name || 'User';
    document.getElementById('chat-avatar-text').textContent = (chat.partner?.name || 'U').charAt(0);
    updateChatUserStatus(chat.partner);
    showView('chat');
    displayMessages();
    await markMessagesAsRead(chat.partner?.id);
}

function displayMessages() {
    const container = document.getElementById('chat-messages');
    if (!container) return;
    
    if (!currentChat?.messages?.length) {
        container.innerHTML = '<div class="chat-start"><div class="chat-start-icon"><i class="fas fa-comments"></i></div><p>Start a conversation</p><span>Say Hi! 👋</span></div>';
        return;
    }
    
    container.innerHTML = '';
    currentChat.messages.forEach(msg => displayMessage(msg));
    container.scrollTop = container.scrollHeight;
}

async function markMessagesAsRead(partnerId) {
    try {
        await supabaseClient.from('messages')
            .update({ status: 'read' })
            .eq('sender_id', partnerId)
            .eq('receiver_id', currentUser.id)
            .neq('status', 'read');
    } catch (e) {}
}

function updateChatUserStatus(user) {
    if (!user) return;
    const statusEl = document.getElementById('chat-status');
    const indicator = document.getElementById('chat-online-indicator');
    
    if (user.is_online) {
        if (statusEl) {
            statusEl.textContent = 'online';
            statusEl.classList.remove('offline');
        }
        if (indicator) indicator.style.display = 'block';
    } else {
        if (statusEl) {
            statusEl.textContent = 'offline';
            statusEl.classList.add('offline');
        }
        if (indicator) indicator.style.display = 'none';
    }
}

// ============================================
// AUTHENTICATION FUNCTIONS
// ============================================

const screens = {
    welcome: document.getElementById('welcome-screen'),
    signup: document.getElementById('signup-screen'),
    login: document.getElementById('login-screen'),
    mainApp: document.getElementById('main-app-screen')
};

function showScreen(name) {
    Object.values(screens).forEach(s => s?.classList.remove('active'));
    screens[name]?.classList.add('active');
}

function showView(name) {
    document.querySelectorAll('.app-view').forEach(v => v.classList.remove('active'));
    document.getElementById(`${name}-view`)?.classList.add('active');
}

async function handleSignup(e) {
    e.preventDefault();
    const name = document.getElementById('signup-name').value.trim();
    const username = document.getElementById('signup-username').value.trim();
    const email = document.getElementById('signup-email').value.trim();
    const phone = document.getElementById('signup-phone').value.trim();
    const password = document.getElementById('signup-password').value;
    const confirmPassword = document.getElementById('signup-confirm-password').value;

    if (password !== confirmPassword) { showToastMessage('Passwords do not match', 'error'); return; }
    if (password.length < 6) { showToastMessage('Password must be at least 6 characters', 'error'); return; }

    const btn = document.getElementById('signup-submit-btn');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Creating...';
    
    try {
        const userCredential = await firebaseAuth.createUserWithEmailAndPassword(email, password);
        const firebaseUser = userCredential.user;
        await firebaseUser.updateProfile({ displayName: name });

        const profileData = {
            id: firebaseUser.uid, name, username, email, phone,
            is_online: true, last_seen: new Date().toISOString(), created_at: new Date().toISOString()
        };
        
        const { error } = await supabaseClient.from('profiles').insert([profileData]);
        if (error && error.code !== '23505') throw error;
        
        showToastMessage('Welcome to SayHi! 🎉', 'success');
    } catch (error) {
        let msg = error.message;
        if (error.code === 'auth/email-already-in-use') msg = 'Email already registered';
        showToastMessage(msg, 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-user-plus"></i> Create Account';
    }
}

async function handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const btn = document.getElementById('login-submit-btn');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Signing In...';
    
    try {
        await firebaseAuth.signInWithEmailAndPassword(email, password);
        showToastMessage('Welcome back! 👋', 'success');
    } catch (error) {
        showToastMessage('Invalid email or password', 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-sign-in-alt"></i> Sign In';
    }
}

async function handleLogout() {
    try {
        if (currentUser) {
            await supabaseClient.from('profiles').update({ is_online: false, last_seen: new Date().toISOString() }).eq('id', currentUser.id);
        }
        cleanupSubscriptions();
        await firebaseAuth.signOut();
        currentUser = null;
        currentChat = null;
        showView('chats');
        showToastMessage('Logged out successfully', 'success');
    } catch (e) { console.error('Logout error:', e); }
}

async function loadCurrentUser(firebaseUser) {
    try {
        let { data: profile, error } = await supabaseClient.from('profiles').select('*').eq('id', firebaseUser.uid).single();
        if (error && error.code === 'PGRST116') {
            const newProfile = {
                id: firebaseUser.uid,
                name: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'User',
                username: firebaseUser.email?.split('@')[0] || 'user',
                email: firebaseUser.email || '',
                phone: '',
                is_online: true,
                last_seen: new Date().toISOString(),
                created_at: new Date().toISOString()
            };
            const { data: created } = await supabaseClient.from('profiles').insert([newProfile]).select().single();
            return created;
        }
        if (error) throw error;
        await supabaseClient.from('profiles').update({ is_online: true, last_seen: new Date().toISOString() }).eq('id', profile.id);
        return profile;
    } catch (e) { return null; }
}

function updateSettingsProfile(profile) {
    document.getElementById('settings-name').textContent = profile.name;
    document.getElementById('settings-email').textContent = profile.email;
    document.getElementById('settings-avatar').textContent = profile.name.charAt(0).toUpperCase();
}

function updateProfilePreview() {
    const name = document.getElementById('signup-name').value.trim();
    document.getElementById('profile-avatar-preview').textContent = name ? name.charAt(0).toUpperCase() : 'S';
    document.getElementById('profile-name-preview').textContent = name || 'New User';
}

function updatePasswordStrength() {
    const pw = document.getElementById('signup-password').value;
    let strength = 0;
    if (pw.length >= 8) strength += 25;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) strength += 25;
    if (/\d/.test(pw)) strength += 25;
    if (/[^a-zA-Z\d]/.test(pw)) strength += 25;
    
    const colors = ['#FF7675', '#FDCB6E', '#00B894', '#00B894'];
    const texts = ['Weak', 'Fair', 'Good', 'Strong'];
    const index = Math.min(Math.floor(strength / 25), 3);
    
    const bar = document.getElementById('password-strength-bar');
    const text = document.getElementById('strength-text');
    if (bar) bar.style.width = strength + '%';
    if (bar) bar.style.background = colors[index];
    if (text) text.textContent = pw ? texts[index] : 'Password strength';
}

async function updateUserName(newName) {
    try {
        const { error } = await supabaseClient.from('profiles').update({ name: newName }).eq('id', currentUser.id);
        if (error) throw error;
        currentUser.name = newName;
        const firebaseUser = firebaseAuth.currentUser;
        if (firebaseUser) await firebaseUser.updateProfile({ displayName: newName });
        document.getElementById('settings-name').textContent = newName;
        document.getElementById('settings-avatar').textContent = newName.charAt(0).toUpperCase();
        await loadChats();
        showToastMessage('Name updated successfully!', 'success');
    } catch (error) {
        showToastMessage('Failed to update name', 'error');
    }
}

// ============================================
// THEME FUNCTIONS
// ============================================

const themeColors = {
    white: { name: 'White', primary: '#ffffff', secondary: '#f5f5f5', text: '#1a1a1a', textSecondary: '#666666', border: '#e0e0e0', accent: '#6C5CE7', messageSent: '#6C5CE7', messageReceived: '#f0f0f0', headerBg: '#ffffff', navBg: '#ffffff' },
    dark: { name: 'Dark', primary: '#1a1a1a', secondary: '#2d2d2d', text: '#ffffff', textSecondary: '#aaaaaa', border: '#3d3d3d', accent: '#6C5CE7', messageSent: '#6C5CE7', messageReceived: '#3d3d3d', headerBg: '#1a1a1a', navBg: '#1a1a1a' }
};

function applyTheme(themeKey) {
    const theme = themeColors[themeKey];
    if (!theme) return;
    document.documentElement.style.setProperty('--theme-primary', theme.primary);
    document.documentElement.style.setProperty('--theme-secondary', theme.secondary);
    document.documentElement.style.setProperty('--theme-text', theme.text);
    document.documentElement.style.setProperty('--theme-text-secondary', theme.textSecondary);
    document.documentElement.style.setProperty('--theme-border', theme.border);
    document.documentElement.style.setProperty('--theme-accent', theme.accent);
    document.documentElement.style.setProperty('--theme-message-sent', theme.messageSent);
    document.documentElement.style.setProperty('--theme-message-received', theme.messageReceived);
    document.documentElement.style.setProperty('--theme-header-bg', theme.headerBg);
    document.documentElement.style.setProperty('--theme-nav-bg', theme.navBg);
    document.body.style.backgroundColor = theme.primary;
    document.body.style.color = theme.text;
    localStorage.setItem('sayhi_theme', themeKey);
}

function loadSavedTheme() {
    const saved = localStorage.getItem('sayhi_theme');
    if (saved && themeColors[saved]) applyTheme(saved);
    else applyTheme('white');
}

function applyFontSizeToAll(size) {
    size = Math.min(24, Math.max(10, parseInt(size)));
    document.body.style.fontSize = size + 'px';
    const chatInput = document.getElementById('message-input');
    if (chatInput) chatInput.style.fontSize = size + 'px';
    document.documentElement.style.setProperty('--theme-font-size', size + 'px');
    localStorage.setItem('sayhi_fontsize', size);
}

function loadSavedFontSize() {
    const saved = localStorage.getItem('sayhi_fontsize');
    if (saved) applyFontSizeToAll(parseInt(saved));
    else applyFontSizeToAll(16);
}

// ============================================
// EVENT LISTENERS
// ============================================

function setupEventListeners() {
    document.getElementById('signup-btn')?.addEventListener('click', () => showScreen('signup'));
    document.getElementById('login-btn')?.addEventListener('click', () => showScreen('login'));
    document.getElementById('switch-to-login')?.addEventListener('click', () => showScreen('login'));
    document.getElementById('switch-to-signup')?.addEventListener('click', () => showScreen('signup'));
    document.getElementById('back-to-welcome-signup')?.addEventListener('click', () => showScreen('welcome'));
    document.getElementById('back-to-welcome-login')?.addEventListener('click', () => showScreen('welcome'));
    
    document.getElementById('signup-form')?.addEventListener('submit', handleSignup);
    document.getElementById('login-form')?.addEventListener('submit', handleLogin);
    document.getElementById('signup-name')?.addEventListener('input', updateProfilePreview);
    document.getElementById('signup-password')?.addEventListener('input', updatePasswordStrength);
    
    document.getElementById('send-message')?.addEventListener('click', sendMessage);
    document.getElementById('message-input')?.addEventListener('keypress', (e) => { if (e.key === 'Enter') sendMessage(); });
    document.getElementById('back-to-chats')?.addEventListener('click', () => showView('chats'));
    
    const emojiBtn = document.getElementById('emoji-btn');
    const emojiPicker = document.getElementById('emoji-picker');
    if (emojiBtn && emojiPicker) {
        emojiBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            emojiPicker.style.display = emojiPicker.style.display === 'block' ? 'none' : 'block';
            if (emojiPicker.style.display === 'block') renderEmojis();
        });
        document.addEventListener('click', (e) => {
            if (!e.target.closest('#emoji-picker') && !e.target.closest('#emoji-btn')) {
                emojiPicker.style.display = 'none';
            }
        });
    }
    
    document.getElementById('attach-file-btn')?.addEventListener('click', () => {
        document.getElementById('file-input')?.click();
    });
    
    document.getElementById('file-input')?.addEventListener('change', (e) => {
        const files = e.target.files;
        if (files && files.length > 0 && currentChat) {
            showUploadPopup(files[0]);
        }
        e.target.value = '';
    });
    
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', () => {
            const view = item.dataset.view;
            showView(view);
            document.querySelectorAll('.nav-item').forEach(nav => nav.classList.remove('active'));
            item.classList.add('active');
        });
    });
    
    document.getElementById('friend-search')?.addEventListener('input', searchUsers);
    document.querySelectorAll('.search-option-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            document.querySelectorAll('.search-option-btn').forEach(b => b.classList.remove('active'));
            this.classList.add('active');
            document.getElementById('friend-search').value = '';
            document.getElementById('users-list').innerHTML = '<div class="empty-state"><i class="fas fa-compass"></i><h3>Find Friends</h3><p>Search to connect</p></div>';
        });
    });
    
    document.getElementById('edit-profile')?.addEventListener('click', () => {
        showCustomModal({
            title: 'Edit Profile',
            input: true,
            placeholder: 'Enter your new name',
            defaultValue: currentUser?.name || '',
            showCancel: true,
            confirmText: 'Save',
            onConfirm: (newName) => {
                if (newName && newName.trim()) updateUserName(newName.trim());
            }
        });
    });
    
    document.getElementById('theme-setting')?.addEventListener('click', () => {
        showCustomModal({
            title: 'Choose Theme',
            customContent: `
                <div style="display:flex; gap:10px; justify-content:center;">
                    <button data-theme="white" style="padding:10px 20px; background:#fff; border:1px solid #ddd; border-radius:20px;">Light</button>
                    <button data-theme="dark" style="padding:10px 20px; background:#333; color:white; border:none; border-radius:20px;">Dark</button>
                </div>
            `,
            showCancel: true,
            confirmText: 'Close',
            onConfirm: () => {},
            onCustomClick: (e) => {
                if (e.target.dataset.theme) {
                    applyTheme(e.target.dataset.theme);
                    showToastMessage('Theme changed!', 'success');
                }
            }
        });
    });
    
    document.getElementById('font-size-setting')?.addEventListener('click', () => {
        const currentSize = parseInt(localStorage.getItem('sayhi_fontsize')) || 16;
        showCustomModal({
            title: 'Font Size',
            customContent: `
                <input type="range" id="font-size-slider" min="10" max="24" step="1" value="${currentSize}" style="width:100%; margin:10px 0;">
                <div style="text-align:center; margin-top:10px;"><span id="preview-size" style="background:var(--theme-accent); color:white; padding:4px 12px; border-radius:20px;">${currentSize}px</span></div>
            `,
            showCancel: true,
            confirmText: 'Apply',
            onConfirm: () => {
                const slider = document.getElementById('font-size-slider');
                if (slider) applyFontSizeToAll(parseInt(slider.value));
            },
            onShow: () => {
                const slider = document.getElementById('font-size-slider');
                const preview = document.getElementById('preview-size');
                if (slider && preview) {
                    slider.addEventListener('input', () => {
                        preview.textContent = slider.value + 'px';
                    });
                }
            }
        });
    });
    
    document.getElementById('logout-btn')?.addEventListener('click', () => {
        showCustomModal({
            title: 'Logout',
            message: 'Are you sure you want to logout?',
            showCancel: true,
            confirmText: 'Logout',
            onConfirm: () => handleLogout()
        });
    });
}

function showCustomModal(options) {
    const existingModal = document.querySelector('.custom-modal-overlay');
    if (existingModal) existingModal.remove();
    
    const modalHTML = `
        <div class="custom-modal-overlay">
            <div class="custom-modal">
                <div class="custom-modal-header">
                    <h3>${options.title || ''}</h3>
                    ${options.subtitle ? `<p>${options.subtitle}</p>` : ''}
                </div>
                <div class="custom-modal-body">
                    ${options.input ? `<input type="text" id="custom-modal-input" class="custom-modal-input" placeholder="${options.placeholder || ''}" value="${options.defaultValue || ''}" autofocus>` : ''}
                    ${options.message ? `<p style="text-align:center;">${options.message}</p>` : ''}
                    ${options.customContent || ''}
                </div>
                <div class="custom-modal-footer">
                    ${options.showCancel ? `<button class="custom-modal-btn custom-modal-btn-secondary" id="custom-modal-cancel">${options.cancelText || 'Cancel'}</button>` : ''}
                    <button class="custom-modal-btn custom-modal-btn-primary" id="custom-modal-confirm">${options.confirmText || 'Confirm'}</button>
                </div>
            </div>
        </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modalHTML);
    
    const modalOverlay = document.querySelector('.custom-modal-overlay');
    const confirmBtn = document.getElementById('custom-modal-confirm');
    const cancelBtn = document.getElementById('custom-modal-cancel');
    const input = document.getElementById('custom-modal-input');
    
    if (input) setTimeout(() => input.focus(), 100);
    
    if (options.onCustomClick) {
        document.querySelectorAll('[data-theme]').forEach(btn => {
            btn.addEventListener('click', (e) => options.onCustomClick(e));
        });
    }
    
    if (options.onShow) setTimeout(() => options.onShow(), 50);
    
    confirmBtn.onclick = () => {
        const inputValue = input ? input.value : null;
        modalOverlay.remove();
        if (options.onConfirm) options.onConfirm(inputValue);
    };
    
    if (cancelBtn) {
        cancelBtn.onclick = () => {
            modalOverlay.remove();
            if (options.onCancel) options.onCancel();
        };
    }
    
    modalOverlay.addEventListener('click', (e) => {
        if (e.target === modalOverlay) {
            modalOverlay.remove();
            if (options.onCancel) options.onCancel();
        }
    });
    
    if (input) {
        input.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') confirmBtn.click();
        });
    }
}

// ============================================
// FRIEND SEARCH FUNCTIONS
// ============================================

async function searchUsers() {
    const term = document.getElementById('friend-search').value.trim();
    const type = document.querySelector('.search-option-btn.active')?.dataset.type;
    const container = document.getElementById('users-list');
    if (term.length < 2) return;
    if (!container) return;
    
    container.innerHTML = '<div class="loading-state"><div class="loading-spinner"></div></div>';
    
    let query = supabaseClient.from('profiles').select('*').neq('id', currentUser.id);
    query = type === 'email' ? query.ilike('email', `%${term}%`) : query.ilike('phone', `%${term}%`);
    const { data: users } = await query;
    
    if (!users?.length) {
        container.innerHTML = '<div class="empty-state"><h3>No Users Found</h3></div>';
        return;
    }
    
    const { data: existingChats } = await supabaseClient.from('messages').select('sender_id,receiver_id')
        .or(`sender_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`);
    
    container.innerHTML = '';
    users.forEach(user => {
        const hasChat = (existingChats || []).some(m => 
            (m.sender_id === currentUser.id && m.receiver_id === user.id) || 
            (m.sender_id === user.id && m.receiver_id === currentUser.id)
        );
        
        const div = document.createElement('div');
        div.className = 'user-item';
        div.innerHTML = `
            <div class="user-avatar">${escapeHtml(user.name.charAt(0))}</div>
            <div class="user-info">
                <div class="user-name">${escapeHtml(user.name)}</div>
                <div class="user-details">${escapeHtml(user.email)}</div>
            </div>
            <button class="add-friend-btn ${hasChat ? 'added' : ''}" data-id="${user.id}">${hasChat ? 'Message' : 'Add'}</button>
        `;
        
        const btn = div.querySelector('.add-friend-btn');
        btn.addEventListener('click', () => startChat(user.id, user.name));
        container.appendChild(div);
    });
}

async function startChat(userId, userName) {
    try {
        const { data: existing } = await supabaseClient.from('messages').select('*')
            .or(`and(sender_id.eq.${currentUser.id},receiver_id.eq.${userId}),and(sender_id.eq.${userId},receiver_id.eq.${currentUser.id})`)
            .limit(1);
        
        if (!existing?.length) {
            await supabaseClient.from('messages').insert([{
                sender_id: currentUser.id,
                receiver_id: userId,
                content: `Hi ${userName}! Let's connect on SayHi 👋`,
                created_at: new Date().toISOString()
            }]);
            showToastMessage(`Message sent to ${userName}!`, 'success');
        }
        
        const { data: partner } = await supabaseClient.from('profiles').select('*').eq('id', userId).single();
        const { data: msgs } = await supabaseClient.from('messages').select('*')
            .or(`and(sender_id.eq.${currentUser.id},receiver_id.eq.${userId}),and(sender_id.eq.${userId},receiver_id.eq.${currentUser.id})`)
            .order('created_at');
        
        openChat({ partner, messages: msgs || [] });
        showView('chat');
        await loadChats();
    } catch (e) { showToastMessage('Failed to start chat', 'error'); }
}

// ============================================
// REALTIME SUBSCRIPTIONS
// ============================================

function setupRealtimeSubscriptions() {
    if (!currentUser) return;
    cleanupSubscriptions();
    
    messageSubscription = supabaseClient.channel('messages')
        .on('postgres_changes', 
            { event: 'INSERT', schema: 'public', table: 'messages', filter: `receiver_id=eq.${currentUser.id}` },
            async (payload) => {
                if (currentChat && payload.new.sender_id === currentChat.partner?.id) {
                    displayMessage(payload.new);
                    await markMessagesAsRead(currentChat.partner.id);
                }
                await loadChats();
            })
        .subscribe();
}

function cleanupSubscriptions() {
    if (messageSubscription) {
        supabaseClient.removeChannel(messageSubscription);
        messageSubscription = null;
    }
}

// ============================================
// INITIALIZE APP
// ============================================

document.addEventListener('DOMContentLoaded', function() {
    console.log('SayHi App Started');
    loadSavedTheme();
    loadSavedFontSize();
    setupEventListeners();
    
    firebaseAuth.onAuthStateChanged(async (firebaseUser) => {
        if (firebaseUser) {
            const profile = await loadCurrentUser(firebaseUser);
            if (profile) {
                currentUser = profile;
                showScreen('mainApp');
                updateSettingsProfile(profile);
                await loadChats();
                setupRealtimeSubscriptions();
            }
        } else {
            currentUser = null;
            currentChat = null;
            cleanupSubscriptions();
            showScreen('welcome');
        }
    });
});








// ============================================
// AI IMAGE GENERATION WITH PUTER.JS (FIXED)
// ============================================

// Image history storage - now stores only references, not image data
let imageHistory = [];

// Load image history from localStorage
function loadImageHistory() {
    const saved = localStorage.getItem('sayhi_ai_history');
    if (saved) {
        try {
            imageHistory = JSON.parse(saved);
            renderImageHistory();
        } catch(e) {
            imageHistory = [];
        }
    }
}

// Save image history to localStorage - uses external storage
function saveImageHistory() {
    // Only keep last 10 images to stay under quota
    if (imageHistory.length > 10) {
        // Remove old images from external storage
        for (let i = 10; i < imageHistory.length; i++) {
            const oldItem = imageHistory[i];
            if (oldItem.url && oldItem.url.startsWith('blob:')) {
                URL.revokeObjectURL(oldItem.url);
            }
        }
        imageHistory = imageHistory.slice(0, 10);
    }
    
    try {
        localStorage.setItem('sayhi_ai_history', JSON.stringify(imageHistory));
    } catch (e) {
        console.warn('Storage quota reached, clearing old history...');
        // If still failing, remove oldest items
        while (imageHistory.length > 5) {
            const oldItem = imageHistory.pop();
            if (oldItem.url && oldItem.url.startsWith('blob:')) {
                URL.revokeObjectURL(oldItem.url);
            }
        }
        try {
            localStorage.setItem('sayhi_ai_history', JSON.stringify(imageHistory));
        } catch (e2) {
            console.error('Still cannot save, clearing all history');
            imageHistory = [];
            localStorage.setItem('sayhi_ai_history', JSON.stringify([]));
        }
        showToastMessage('Old history cleared to free up space', 'warning');
    }
}

// Store image as data URL only for current session
function storeImageAsDataURL(imageUrl, callback) {
    // Only convert to data URL if it's a blob URL
    if (imageUrl.startsWith('blob:')) {
        fetch(imageUrl)
            .then(response => response.blob())
            .then(blob => {
                const reader = new FileReader();
                reader.onloadend = () => {
                    callback(reader.result);
                };
                reader.readAsDataURL(blob);
            })
            .catch(() => callback(imageUrl));
    } else {
        callback(imageUrl);
    }
}

// Add image to history - MODIFIED to not store full image data
function addToHistory(imageUrl, prompt, model) {
    // Don't store blob URLs directly - they expire
    // Store as regular URL or fetch as data URL
    
    storeImageAsDataURL(imageUrl, (storedUrl) => {
        imageHistory.unshift({
            url: storedUrl,
            prompt: prompt,
            model: model,
            timestamp: Date.now()
        });
        saveImageHistory();
        renderImageHistory();
    });
}

// Render image history grid
function renderImageHistory() {
    const historyContainer = document.getElementById('image-history');
    if (!historyContainer) return;
    
    if (imageHistory.length === 0) {
        historyContainer.innerHTML = '<div style="text-align:center; padding:2rem; color:var(--theme-text-secondary); grid-column:1/-1;">No history yet. Generate some images!</div>';
        return;
    }
    
    historyContainer.innerHTML = imageHistory.map((item, index) => `
        <div class="history-image-item" data-url="${escapeHtml(item.url)}" data-prompt="${escapeHtml(item.prompt || '')}">
            <img src="${item.url}" alt="Generated image" loading="lazy">
            <button class="delete-history-item" data-index="${index}">
                <i class="fas fa-times"></i>
            </button>
        </div>
    `).join('');
    
    // Add click handlers to history items
    document.querySelectorAll('.history-image-item').forEach(item => {
        item.addEventListener('click', (e) => {
            if (!e.target.closest('.delete-history-item')) {
                const url = item.dataset.url;
                displayGeneratedImage(url, item.dataset.prompt);
            }
        });
        
        const deleteBtn = item.querySelector('.delete-history-item');
        if (deleteBtn) {
            deleteBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const index = parseInt(deleteBtn.dataset.index);
                // Revoke blob URL if needed
                const removedItem = imageHistory[index];
                if (removedItem && removedItem.url && removedItem.url.startsWith('blob:')) {
                    URL.revokeObjectURL(removedItem.url);
                }
                imageHistory.splice(index, 1);
                saveImageHistory();
                renderImageHistory();
                showToastMessage('Image removed from history', 'success');
            });
        }
    });
}

// Display generated image in result container
function displayGeneratedImage(imageUrl, prompt) {
    const resultContainer = document.getElementById('image-result');
    if (!resultContainer) return;
    
    resultContainer.innerHTML = `
        <div style="padding: var(--space-lg);">
            <img src="${imageUrl}" alt="Generated image" class="generated-image" style="width:100%;" id="current-displayed-image">
            <div class="image-actions">
                <button class="image-action-btn download-action-btn" id="download-generated-img">
                    <i class="fas fa-download"></i> Download
                </button>
                <button class="image-action-btn" id="share-generated-img">
                    <i class="fas fa-share-alt"></i> Share to Chat
                </button>
                <button class="image-action-btn" id="copy-generated-img">
                    <i class="fas fa-copy"></i> Copy Link
                </button>
            </div>
            ${prompt ? `<div style="margin-top: var(--space-md); padding: var(--space-md); background: var(--theme-primary); border-radius: var(--r-md); font-size: 0.8rem; color: var(--theme-text-secondary);"><i class="fas fa-quote-left"></i> ${escapeHtml(prompt.substring(0, 100))}${prompt.length > 100 ? '...' : ''}</div>` : ''}
        </div>
    `;
    
    const currentImage = document.getElementById('current-displayed-image');
    
    // Download button handler
    const downloadBtn = document.getElementById('download-generated-img');
    if (downloadBtn) {
        downloadBtn.addEventListener('click', () => {
            fetch(imageUrl)
                .then(response => response.blob())
                .then(blob => {
                    const link = document.createElement('a');
                    const blobUrl = URL.createObjectURL(blob);
                    link.href = blobUrl;
                    link.download = `sayhi_ai_image_${Date.now()}.png`;
                    link.click();
                    URL.revokeObjectURL(blobUrl);
                    showToastMessage('Image downloaded!', 'success');
                })
                .catch(() => {
                    const link = document.createElement('a');
                    link.href = imageUrl;
                    link.download = `sayhi_ai_image_${Date.now()}.png`;
                    link.click();
                    showToastMessage('Image downloaded!', 'success');
                });
        });
    }
    
    // Share to chat button handler
    const shareBtn = document.getElementById('share-generated-img');
    if (shareBtn) {
        shareBtn.addEventListener('click', async () => {
            if (!currentChat) {
                showToastMessage('Open a chat first to share images', 'error');
                return;
            }
            
            // Show loading
            shareBtn.disabled = true;
            shareBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sharing...';
            
            try {
                // Upload to Cloudinary first for permanent storage
                fetch(imageUrl)
                    .then(response => response.blob())
                    .then(async (blob) => {
                        const file = new File([blob], `ai_image_${Date.now()}.png`, { type: 'image/png' });
                        
                        // Show upload progress
                        showToastMessage('Uploading to cloud...', 'info');
                        
                        const result = await uploadToCloudinary(file, (percent) => {
                            if (percent === 100) {
                                showToastMessage('Upload complete! Sending...', 'success');
                            }
                        });
                        
                        if (result && result.url) {
                            const messageInput = document.getElementById('message-input');
                            if (messageInput) {
                                messageInput.value = result.url;
                                await sendMessage();
                                showToastMessage('Image shared to chat!', 'success');
                                showView('chats');
                                document.querySelectorAll('.nav-item').forEach(nav => nav.classList.remove('active'));
                                document.querySelector('.nav-item[data-view="chats"]').classList.add('active');
                            }
                        }
                    })
                    .catch(async (error) => {
                        console.error('Upload error:', error);
                        // Fallback: just share the current URL
                        const messageInput = document.getElementById('message-input');
                        if (messageInput) {
                            messageInput.value = imageUrl;
                            await sendMessage();
                            showToastMessage('Image link shared (temporary)', 'success');
                        }
                    });
            } catch (error) {
                showToastMessage('Failed to share image', 'error');
            } finally {
                shareBtn.disabled = false;
                shareBtn.innerHTML = '<i class="fas fa-share-alt"></i> Share to Chat';
            }
        });
    }
    
    // Copy link button handler
    const copyBtn = document.getElementById('copy-generated-img');
    if (copyBtn) {
        copyBtn.addEventListener('click', () => {
            navigator.clipboard.writeText(imageUrl);
            showToastMessage('Image link copied to clipboard!', 'success');
        });
    }
}

// Generate image using Puter.js
async function generateImage() {
    const promptInput = document.getElementById('ai-prompt');
    const prompt = promptInput?.value.trim();
    
    if (!prompt) {
        showToastMessage('Please describe the image you want to create', 'error');
        return;
    }
    
    const modelSelect = document.getElementById('ai-model');
    const model = modelSelect?.value || 'gpt-image-2';
    
    const qualitySelect = document.getElementById('ai-quality');
    const quality = qualitySelect?.value || 'low';
    
    const generateBtn = document.getElementById('generate-image-btn');
    const resultContainer = document.getElementById('image-result');
    
    generateBtn.disabled = true;
    generateBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Generating...';
    
    resultContainer.innerHTML = `
        <div class="loading-generate">
            <div class="loading-spinner"></div>
            <p>Creating your masterpiece...</p>
            <p style="font-size:0.75rem; margin-top:var(--space-sm);">Using ${model} model</p>
        </div>
    `;
    
    try {
        let options = { model: model };
        
        if (model.startsWith('gpt-image') && quality !== 'low') {
            options.quality = quality;
        }
        
        const imageElement = await puter.ai.txt2img(prompt, options);
        
        let imageUrl = imageElement.src;
        
        // Convert blob URL to a more permanent data URL for history
        if (imageUrl.startsWith('blob:')) {
            const response = await fetch(imageUrl);
            const blob = await response.blob();
            // Compress if too large (optional)
            if (blob.size > 500000) { // If larger than 500KB
                const compressedBlob = await compressImage(blob);
                imageUrl = URL.createObjectURL(compressedBlob);
            } else {
                imageUrl = URL.createObjectURL(blob);
            }
        }
        
        displayGeneratedImage(imageUrl, prompt);
        addToHistory(imageUrl, prompt, model);
        showToastMessage('Image generated successfully! 🎨', 'success');
        
    } catch (error) {
        console.error('Image generation error:', error);
        let errorMsg = error.message || 'Unknown error';
        if (errorMsg.includes('quota')) {
            errorMsg = 'Storage full. Clear some history and try again.';
        }
        resultContainer.innerHTML = `
            <div class="empty-ai-state">
                <i class="fas fa-exclamation-triangle"></i>
                <h3>Generation Failed</h3>
                <p>${errorMsg}</p>
            </div>
        `;
        showToastMessage('Failed to generate image: ' + errorMsg, 'error');
    } finally {
        generateBtn.disabled = false;
        generateBtn.innerHTML = '<i class="fas fa-magic"></i> Generate Image';
    }
}

// Optional: Compress image before storing
function compressImage(blob, maxSizeMB = 0.5) {
    return new Promise((resolve) => {
        const img = new Image();
        const url = URL.createObjectURL(blob);
        img.onload = () => {
            const canvas = document.createElement('canvas');
            let width = img.width;
            let height = img.height;
            
            // Scale down if too large
            const maxDimension = 1024;
            if (width > maxDimension || height > maxDimension) {
                if (width > height) {
                    height = (height * maxDimension) / width;
                    width = maxDimension;
                } else {
                    width = (width * maxDimension) / height;
                    height = maxDimension;
                }
            }
            
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);
            
            canvas.toBlob(resolve, 'image/jpeg', 0.8);
            URL.revokeObjectURL(url);
        };
        img.src = url;
    });
}

// Show/hide quality selector based on model selection
function updateQualitySelector() {
    const modelSelect = document.getElementById('ai-model');
    const qualitySelector = document.getElementById('quality-selector');
    
    if (!modelSelect || !qualitySelector) return;
    
    const model = modelSelect.value;
    if (model.startsWith('gpt-image')) {
        qualitySelector.style.display = 'block';
    } else {
        qualitySelector.style.display = 'none';
    }
}

// Clear all history with warning
function clearHistory() {
    showCustomModal({
        title: 'Clear History',
        message: 'Are you sure you want to clear all generated images? This cannot be undone and will free up storage space.',
        showCancel: true,
        confirmText: 'Clear All',
        onConfirm: () => {
            // Revoke all blob URLs
            imageHistory.forEach(item => {
                if (item.url && item.url.startsWith('blob:')) {
                    URL.revokeObjectURL(item.url);
                }
            });
            imageHistory = [];
            saveImageHistory();
            renderImageHistory();
            showToastMessage('History cleared! Storage space freed up.', 'success');
        }
    });
}

// Setup AI Image Navigation
function setupAIImageNavigation() {
    const navItems = document.querySelectorAll('.nav-item');
    navItems.forEach(item => {
        const view = item.dataset.view;
        if (view === 'ai-image') {
            item.addEventListener('click', () => {
                showView('ai-image');
                navItems.forEach(nav => nav.classList.remove('active'));
                item.classList.add('active');
                loadImageHistory();
            });
        }
    });
    
    const generateBtn = document.getElementById('generate-image-btn');
    if (generateBtn) {
        generateBtn.addEventListener('click', generateImage);
    }
    
    const modelSelect = document.getElementById('ai-model');
    if (modelSelect) {
        modelSelect.addEventListener('change', updateQualitySelector);
    }
    
    const clearBtn = document.getElementById('clear-history-btn');
    if (clearBtn) {
        clearBtn.addEventListener('click', clearHistory);
    }
    
    const promptInput = document.getElementById('ai-prompt');
    if (promptInput) {
        promptInput.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                generateImage();
            }
        });
    }
}

// Initialize AI features when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() {
        setTimeout(() => {
            setupAIImageNavigation();
            loadImageHistory();
            updateQualitySelector();
        }, 500);
    });
} else {
    setTimeout(() => {
        setupAIImageNavigation();
        loadImageHistory();
        updateQualitySelector();
    }, 500);
}

// ============================================
// UPDATE NAVIGATION TO INCLUDE AI IMAGE
// ============================================

// Override the navigation setup to include AI Image view
function setupAIImageNavigation() {
    // Add AI Image view to navigation
    const navItems = document.querySelectorAll('.nav-item');
    navItems.forEach(item => {
        const view = item.dataset.view;
        if (view === 'ai-image') {
            item.addEventListener('click', () => {
                showView('ai-image');
                navItems.forEach(nav => nav.classList.remove('active'));
                item.classList.add('active');
                // Load history when opening AI view
                loadImageHistory();
            });
        }
    });
    
    // Setup generate button
    const generateBtn = document.getElementById('generate-image-btn');
    if (generateBtn) {
        generateBtn.addEventListener('click', generateImage);
    }
    
    // Setup model selector change
    const modelSelect = document.getElementById('ai-model');
    if (modelSelect) {
        modelSelect.addEventListener('change', updateQualitySelector);
    }
    
    // Setup clear history button
    const clearBtn = document.getElementById('clear-history-btn');
    if (clearBtn) {
        clearBtn.addEventListener('click', clearHistory);
    }
    
    // Setup prompt enter key (Ctrl+Enter to generate)
    const promptInput = document.getElementById('ai-prompt');
    if (promptInput) {
        promptInput.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                generateImage();
            }
        });
    }
}

// Call this after DOM is loaded
document.addEventListener('DOMContentLoaded', function() {
    // Small delay to ensure everything is loaded
    setTimeout(() => {
        setupAIImageNavigation();
        loadImageHistory();
        updateQualitySelector();
    }, 500);
});