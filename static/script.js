// Global state
let allNotes = [];
let filteredNotes = [];
let selectedNote = null;
let currentTweetText = "";

// DOM Elements
const refreshBtn = document.getElementById('refreshBtn');
const refreshSpinner = document.getElementById('refreshSpinner');
const statusIndicator = document.getElementById('statusIndicator');
const statusText = document.getElementById('statusText');
const searchInput = document.getElementById('searchInput');
const typeFilter = document.getElementById('typeFilter');
const notesCount = document.getElementById('notesCount');
const notesContainer = document.getElementById('notesContainer');
const loadingState = document.getElementById('loadingState');
const errorState = document.getElementById('errorState');
const errorMessage = document.getElementById('errorMessage');
const emptyState = document.getElementById('emptyState');
const retryBtn = document.getElementById('retryBtn');

// Composer DOM Elements
const noSelectionState = document.getElementById('noSelectionState');
const selectionState = document.getElementById('selectionState');
const clearSelectionBtn = document.getElementById('clearSelectionBtn');
const detailType = document.getElementById('detailType');
const detailDate = document.getElementById('detailDate');
const detailContent = document.getElementById('detailContent');
const tweetTextArea = document.getElementById('tweetTextArea');
const charCounter = document.getElementById('charCounter');
const charRing = document.getElementById('charRing');
const tweetBtn = document.getElementById('tweetBtn');
const resetTweetBtn = document.getElementById('resetTweetBtn');

// Twitter URL shortener length constant (23 characters for all HTTPS links)
const TWITTER_URL_LENGTH = 23;
const MAX_TWEET_CHARS = 280;

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
    fetchReleaseNotes();
    
    // Add event listeners
    refreshBtn.addEventListener('click', fetchReleaseNotes);
    retryBtn.addEventListener('click', fetchReleaseNotes);
    searchInput.addEventListener('input', filterAndRenderNotes);
    typeFilter.addEventListener('change', filterAndRenderNotes);
    clearSelectionBtn.addEventListener('click', deselectNote);
    
    tweetTextArea.addEventListener('input', handleTweetTextInput);
    tweetBtn.addEventListener('click', performTweet);
    resetTweetBtn.addEventListener('click', () => {
        if (selectedNote) {
            generateDefaultTweet(selectedNote);
        }
    });
});

// Fetch notes from Flask backend
async function fetchReleaseNotes() {
    // UI state loading
    setLoadingState(true);
    
    try {
        const response = await fetch('/api/notes');
        const data = await response.json();
        
        if (data.status === 'success') {
            allNotes = data.notes;
            setLoadingState(false);
            setStatus('ready', 'Connected');
            filterAndRenderNotes();
        } else {
            throw new Error(data.message || 'Unknown server error');
        }
    } catch (error) {
        console.error('Error fetching notes:', error);
        setLoadingState(false, error.message);
        setStatus('error', 'Error Syncing');
    }
}

// Set UI state for loading/error
function setLoadingState(isLoading, errorMsg = '') {
    if (isLoading) {
        loadingState.classList.remove('hidden');
        errorState.classList.add('hidden');
        emptyState.classList.add('hidden');
        notesContainer.classList.add('hidden');
        refreshSpinner.classList.add('spinning');
        refreshBtn.disabled = true;
        setStatus('loading', 'Syncing...');
    } else {
        loadingState.classList.add('hidden');
        refreshSpinner.classList.remove('spinning');
        refreshBtn.disabled = false;
        
        if (errorMsg) {
            errorState.classList.remove('hidden');
            errorMessage.textContent = errorMsg;
            notesContainer.classList.add('hidden');
        } else {
            notesContainer.classList.remove('hidden');
        }
    }
}

// Set Header Status text and color indicator
function setStatus(type, text) {
    statusIndicator.className = `status-indicator ${type}`;
    statusText.textContent = text;
}

// Filter notes in memory and render
function filterAndRenderNotes() {
    const searchVal = searchInput.value.toLowerCase().trim();
    const typeVal = typeFilter.value;
    
    filteredNotes = allNotes.filter(note => {
        const matchesSearch = note.content_text.toLowerCase().includes(searchVal) || 
                              note.date.toLowerCase().includes(searchVal) ||
                              note.type.toLowerCase().includes(searchVal);
        const matchesType = typeVal === 'all' || note.type === typeVal;
        
        return matchesSearch && matchesType;
    });
    
    // Update counter
    notesCount.textContent = `${filteredNotes.length} update${filteredNotes.length === 1 ? '' : 's'} found`;
    
    // Render list
    renderNotesList();
}

// Render filtered notes list into the DOM
function renderNotesList() {
    notesContainer.innerHTML = '';
    
    if (filteredNotes.length === 0) {
        emptyState.classList.remove('hidden');
        return;
    }
    
    emptyState.classList.add('hidden');
    
    filteredNotes.forEach(note => {
        const card = document.createElement('article');
        card.className = `note-card ${selectedNote && selectedNote.id === note.id ? 'selected' : ''}`;
        card.setAttribute('data-id', note.id);
        
        const badgeClass = getBadgeClass(note.type);
        
        card.innerHTML = `
            <div class="note-meta">
                <span class="badge ${badgeClass}">${note.type}</span>
                <span class="note-date">${note.date}</span>
            </div>
            <div class="note-preview">${escapeHtml(note.content_text)}</div>
        `;
        
        card.addEventListener('click', () => selectNote(note));
        notesContainer.appendChild(card);
    });
}

// Map feed update categories to badge colors
function getBadgeClass(type) {
    const lowerType = type.toLowerCase();
    if (lowerType.includes('feature')) return 'badge-feature';
    if (lowerType.includes('announce')) return 'badge-announcement';
    if (lowerType.includes('issue')) return 'badge-issue';
    if (lowerType.includes('deprecat')) return 'badge-deprecation';
    if (lowerType.includes('chang')) return 'badge-changed';
    return 'badge-default';
}

// Select a release note
function selectNote(note) {
    selectedNote = note;
    
    // Update active highlight in UI
    document.querySelectorAll('.note-card').forEach(card => {
        if (card.getAttribute('data-id') === note.id) {
            card.classList.add('selected');
        } else {
            card.classList.remove('selected');
        }
    });
    
    // Toggle composer view
    noSelectionState.classList.add('hidden');
    selectionState.classList.remove('hidden');
    
    // Fill details
    detailType.textContent = note.type;
    detailType.className = `badge ${getBadgeClass(note.type)}`;
    detailDate.textContent = note.date;
    detailContent.innerHTML = note.content_html;
    
    // Generate default tweet text
    generateDefaultTweet(note);
}

// Deselect note
function deselectNote() {
    selectedNote = null;
    document.querySelectorAll('.note-card').forEach(card => card.classList.remove('selected'));
    noSelectionState.classList.remove('hidden');
    selectionState.classList.add('hidden');
}

// Generate templates for tweets
function generateDefaultTweet(note) {
    const typeLabel = note.type.toUpperCase();
    const dateLabel = note.date;
    const url = "https://cloud.google.com/bigquery/docs/release-notes";
    
    // Basic structure: "BigQuery #{Type} ({Date}): {Text}...\n\nRead more: {URL}"
    const hashtag = note.type.replace(/\s+/g, '');
    const prefix = `BigQuery #${hashtag} (${dateLabel}): `;
    const suffix = `\n\n#BigQuery #GCP\nRead more: ${url}`;
    
    // Calculate space for description
    // Remember that URLs count as exactly 23 characters in Twitter
    const prefixLen = prefix.length;
    const suffixLen = suffix.length - url.length + TWITTER_URL_LENGTH;
    const availableDescLen = MAX_TWEET_CHARS - (prefixLen + suffixLen);
    
    let desc = note.content_text;
    if (desc.length > availableDescLen) {
        desc = desc.substring(0, availableDescLen - 3) + "...";
    }
    
    const defaultText = `${prefix}${desc}${suffix}`;
    tweetTextArea.value = defaultText;
    updateTweetCounter(defaultText);
}

// Handle text input changes in composer
function handleTweetTextInput() {
    updateTweetCounter(tweetTextArea.value);
}

// Character counter and visual circular progress update
function updateTweetCounter(text) {
    // Count URLs as 23 characters for Twitter compatibility
    const length = calculateTwitterLength(text);
    const remaining = MAX_TWEET_CHARS - length;
    
    charCounter.textContent = remaining;
    
    // Adjust colors based on remaining count
    if (remaining < 0) {
        charCounter.className = 'char-count danger';
        tweetBtn.disabled = true;
    } else if (remaining <= 20) {
        charCounter.className = 'char-count warning';
        tweetBtn.disabled = false;
    } else {
        charCounter.className = 'char-count';
        tweetBtn.disabled = false;
    }
    
    // Circular progress ring calculation
    // Radius = 9, Perimeter = 2 * PI * r = 56.548
    const r = 9;
    const c = 2 * Math.PI * r;
    let offset;
    
    if (remaining < 0) {
        offset = 0; // complete ring
        charRing.style.stroke = 'var(--color-deprecation)';
    } else {
        const percentage = Math.min(100, (length / MAX_TWEET_CHARS) * 100);
        offset = c - (percentage / 100) * c;
        
        if (remaining <= 20) {
            charRing.style.stroke = 'var(--color-issue)';
        } else {
            charRing.style.stroke = 'var(--primary)';
        }
    }
    
    charRing.style.strokeDashoffset = offset;
}

// Compute Twitter specific length, accounting for shortened links
function calculateTwitterLength(text) {
    const urlRegex = /https?:\/\/[^\s]+/g;
    let len = text.length;
    let match;
    
    // Reset regex index
    urlRegex.lastIndex = 0;
    
    while ((match = urlRegex.exec(text)) !== null) {
        len = len - match[0].length + TWITTER_URL_LENGTH;
    }
    
    return len;
}

// Open Twitter web intent
function performTweet() {
    const tweetText = tweetTextArea.value;
    const tweetUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}`;
    window.open(tweetUrl, '_blank');
}

// Helper to escape HTML tags in text string
function escapeHtml(unsafe) {
    return unsafe
         .replace(/&/g, "&amp;")
         .replace(/</g, "&lt;")
         .replace(/>/g, "&gt;")
         .replace(/"/g, "&quot;")
         .replace(/'/g, "&#039;");
}
