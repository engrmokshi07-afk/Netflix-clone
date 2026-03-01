// ===============================
// CONFIGURATION
// ===============================
const API_KEY = "1ab98a52d90a07adf0214a3929ea70bb";
const BASE_URL = "https://api.themoviedb.org/3";
const IMG_BASE = "https://image.tmdb.org/t/p/w500";
const IMG_BACKDROP = "https://image.tmdb.org/t/p/w1280";

// TMDB genre IDs mapping
// FIX: Original code used movie.category which doesn't exist in TMDB API
const GENRE_MAP = {
  "action":      28,
  "drama":       18,
  "comedy":      35,
  "sci-fi":      878,
  "thriller":    53,
  "horror":      27,
  "romance":     10749,
  "documentary": 99
};

// State
let allMovies = [];       // trending movies
let actionMovies = [];    // dedicated action fetch
let scifiMovies = [];     // dedicated sci-fi fetch
let newMovies = [];       // now playing
let featuredMovie = null;
let trailerTimer = null;

// ===============================
// INIT — single DOMContentLoaded
// FIX: Original had TWO DOMContentLoaded listeners, causing double execution
// ===============================
document.addEventListener("DOMContentLoaded", () => {
  createParticles();
  setupNavbarScroll();
  setupSearch();
  renderShimmers();   // show loading placeholders immediately
  fetchAllData();     // then fetch real data
});

// ===============================
// FETCH ALL DATA
// ===============================
async function fetchAllData() {
  try {
    const [trendingRes, actionRes, scifiRes, newRes] = await Promise.all([
      fetch(`${BASE_URL}/trending/movie/week?api_key=${API_KEY}`),
      fetch(`${BASE_URL}/discover/movie?api_key=${API_KEY}&with_genres=28&sort_by=popularity.desc`),
      fetch(`${BASE_URL}/discover/movie?api_key=${API_KEY}&with_genres=878&sort_by=popularity.desc`),
      fetch(`${BASE_URL}/movie/now_playing?api_key=${API_KEY}`)
    ]);

    const [trendingData, actionData, scifiData, newData] = await Promise.all([
      trendingRes.json(),
      actionRes.json(),
      scifiRes.json(),
      newRes.json()
    ]);

    allMovies   = trendingData.results || [];
    actionMovies = actionData.results  || [];
    scifiMovies  = scifiData.results   || [];
    newMovies    = newData.results     || [];

    // FIX: featuredMovie was set before fetch completed — now set after
    featuredMovie = allMovies[0] || null;

    updateHero();
    populateRows();

    // Wire up hero "More Info" button now that featuredMovie exists
    document.getElementById("heroInfoBtn").onclick = () => {
      if (featuredMovie) openModal(featuredMovie);
    };

  } catch (err) {
    console.error("Failed to fetch movies:", err);
    showToast("⚠ Failed to load movies. Check your API key.");
  }
}

// ===============================
// HERO UPDATE with real movie
// ===============================
function updateHero() {
  if (!featuredMovie) return;

  const bg = document.querySelector(".hero-bg");
  if (featuredMovie.backdrop_path) {
    bg.style.backgroundImage = `url(${IMG_BACKDROP + featuredMovie.backdrop_path})`;
    bg.style.backgroundSize = "cover";
    bg.style.backgroundPosition = "center";
    bg.style.backgroundRepeat = "no-repeat";
  }

  const titleEl = document.getElementById("heroTitle");
  const words = featuredMovie.title.split(" ");
  const mid = Math.ceil(words.length / 2);
  const line1 = words.slice(0, mid).join(" ");
  const line2 = words.slice(mid).join(" ");
  titleEl.innerHTML = line2
    ? `${line1}<br><span>${line2}</span>`
    : `<span>${line1}</span>`;

  document.getElementById("heroDesc").textContent =
    featuredMovie.overview || "No description available.";
}

// ===============================
// SHIMMER PLACEHOLDERS
// ===============================
function renderShimmers() {
  const rowIds = ["continue", "trending", "top10", "new", "action-row", "scifi"];
  rowIds.forEach(id => {
    const row = document.getElementById(id);
    if (!row) return;
    row.innerHTML = "";
    for (let i = 0; i < 8; i++) {
      const shimmer = document.createElement("div");
      shimmer.className = "card shimmer";
      row.appendChild(shimmer);
    }
  });
}

// ===============================
// CREATE MOVIE CARD
// ===============================
function createCard(movie, isTop10 = false, index = 0, showProgress = false) {
  const card = document.createElement("div");
  card.className = isTop10 ? "card top10" : "card";
  card.dataset.movieId = movie.id;
  card.dataset.genres = JSON.stringify(movie.genre_ids || []);
  card.dataset.title = (movie.title || "").toLowerCase();

  // Trailer on hover with delay to avoid spamming API
  card.addEventListener("mouseenter", () => {
    trailerTimer = setTimeout(() => playTrailerPreview(movie.id, card), 1200);
  });
  card.addEventListener("mouseleave", () => {
    clearTimeout(trailerTimer);
    stopTrailerPreview(card);
  });

  card.onclick = () => openModal(movie);

  const imgSrc = movie.poster_path
    ? IMG_BASE + movie.poster_path
    : "https://via.placeholder.com/200x120/1a1a1a/808080?text=No+Image";

  card.innerHTML = `
    ${isTop10 ? `<div class="card-number">${index + 1}</div>` : ""}
    <img src="${imgSrc}" class="card-thumb" alt="${movie.title}" loading="lazy">
    <div class="card-overlay">
      <div class="card-title">${movie.title || "Unknown"}</div>
      <div class="card-meta">
        ${movie.release_date?.split("-")[0] || ""}
        • <span class="card-rating">★ ${(movie.vote_average || 0).toFixed(1)}</span>
      </div>
    </div>
    ${showProgress ? `
      <div class="progress-bar">
        <div class="progress-fill" style="width:${Math.floor(Math.random() * 80 + 10)}%"></div>
      </div>
    ` : ""}
  `;

  return card;
}

// ===============================
// POPULATE ALL ROWS
// FIX: action/scifi rows now use dedicated genre-fetched data
// FIX: proper null checks and row ID corrected (action → action-row)
// ===============================
function populateRows() {
  // Continue Watching — random subset of trending
  const continueRow = document.getElementById("continue");
  continueRow.innerHTML = "";
  shuffleArray([...allMovies]).slice(0, 10).forEach(movie => {
    continueRow.appendChild(createCard(movie, false, 0, true));
  });

  // Trending
  const trendingRow = document.getElementById("trending");
  trendingRow.innerHTML = "";
  allMovies.forEach(movie => trendingRow.appendChild(createCard(movie)));

  // Top 10 (sorted by rating, with rank number)
  // FIX: was showing vote_average as the number, now shows rank 1-10
  const top10Row = document.getElementById("top10");
  top10Row.innerHTML = "";
  [...allMovies]
    .sort((a, b) => b.vote_average - a.vote_average)
    .slice(0, 10)
    .forEach((movie, i) => top10Row.appendChild(createCard(movie, true, i)));

  // New Releases (now playing)
  const newRow = document.getElementById("new");
  newRow.innerHTML = "";
  newMovies.forEach(movie => newRow.appendChild(createCard(movie)));

  // Action — dedicated genre fetch
  const actionRow = document.getElementById("action-row");
  actionRow.innerHTML = "";
  actionMovies.forEach(movie => actionRow.appendChild(createCard(movie)));

  // Sci-Fi — dedicated genre fetch
  const scifiRow = document.getElementById("scifi");
  scifiRow.innerHTML = "";
  scifiMovies.forEach(movie => scifiRow.appendChild(createCard(movie)));
}

// ===============================
// TRAILER PREVIEW
// ===============================
async function playTrailerPreview(movieId, card) {
  try {
    const res = await fetch(`${BASE_URL}/movie/${movieId}/videos?api_key=${API_KEY}`);
    const data = await res.json();
    const trailer = data.results?.find(v => v.type === "Trailer" && v.site === "YouTube");
    if (!trailer) return;

    // Don't add if card no longer hovered
    if (!card.matches(":hover")) return;

    const iframe = document.createElement("iframe");
    iframe.src = `https://www.youtube.com/embed/${trailer.key}?autoplay=1&mute=1&controls=0&loop=1&playlist=${trailer.key}`;
    iframe.className = "trailer-preview";
    iframe.allow = "autoplay";
    iframe.setAttribute("allowfullscreen", "");
    card.appendChild(iframe);
  } catch (e) {
    // Silently fail — trailer preview is non-critical
  }
}

function stopTrailerPreview(card) {
  const iframe = card.querySelector("iframe.trailer-preview");
  if (iframe) iframe.remove();
}

// ===============================
// MODAL
// FIX: Added missing #modalTrailer element in HTML
// FIX: Proper tags from genre_ids using GENRE_MAP
// ===============================
async function openModal(movie) {
  if (!movie) return;

  document.getElementById("modalTitle").textContent = movie.title || "Unknown";
  document.getElementById("modalDesc").textContent = movie.overview || "No description available.";

  // Backdrop
  const bgEl = document.getElementById("modalBg");
  bgEl.style.background = movie.backdrop_path
    ? `url(${IMG_BACKDROP + movie.backdrop_path}) center/cover no-repeat`
    : "linear-gradient(135deg, #1a0000, #2d0505)";

  // Tags from genre_ids
  const tagsEl = document.getElementById("modalTags");
  tagsEl.innerHTML = "";

  if (movie.release_date) {
    const yearTag = document.createElement("span");
    yearTag.className = "tag";
    yearTag.textContent = movie.release_date.split("-")[0];
    tagsEl.appendChild(yearTag);
  }

  if (movie.vote_average) {
    const ratingTag = document.createElement("span");
    ratingTag.className = "tag";
    ratingTag.textContent = `★ ${movie.vote_average.toFixed(1)}`;
    tagsEl.appendChild(ratingTag);
  }

  // Map genre IDs to names
  const reverseGenreMap = {};
  Object.entries(GENRE_MAP).forEach(([name, id]) => reverseGenreMap[id] = name);
  (movie.genre_ids || []).slice(0, 3).forEach(gid => {
    if (reverseGenreMap[gid]) {
      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = reverseGenreMap[gid].charAt(0).toUpperCase() + reverseGenreMap[gid].slice(1);
      tagsEl.appendChild(tag);
    }
  });

  // Clear trailer before fetching
  const trailerContainer = document.getElementById("modalTrailer");
  trailerContainer.innerHTML = "";

  document.getElementById("modalOverlay").classList.add("active");

  // Fetch trailer
  try {
    const res = await fetch(`${BASE_URL}/movie/${movie.id}/videos?api_key=${API_KEY}`);
    const data = await res.json();
    const trailer = data.results?.find(v => v.type === "Trailer" && v.site === "YouTube");

    if (trailer) {
      trailerContainer.innerHTML = `
        <iframe
          width="100%" height="315"
          src="https://www.youtube.com/embed/${trailer.key}?rel=0"
          frameborder="0"
          allowfullscreen>
        </iframe>
      `;
    }
  } catch (e) {
    console.warn("Could not load trailer:", e);
  }
}

function closeModal(e) {
  if (e.target === document.getElementById("modalOverlay")) closeModalDirect();
}

function closeModalDirect() {
  document.getElementById("modalOverlay").classList.remove("active");
  // Stop trailer when modal closes
  document.getElementById("modalTrailer").innerHTML = "";
}

// ===============================
// CATEGORY FILTER
// FIX: Original used movie.category (non-existent) — now uses genre_ids correctly
// ===============================
function filterCategory(element, category) {
  document.querySelectorAll(".category-chip").forEach(c => c.classList.remove("active"));
  element.classList.add("active");

  if (category === "all") {
    populateRows();
    return;
  }

  const genreId = GENRE_MAP[category];
  const filtered = [
    ...allMovies,
    ...actionMovies,
    ...scifiMovies,
    ...newMovies
  ].filter((movie, idx, self) =>
    self.findIndex(m => m.id === movie.id) === idx && // deduplicate
    (movie.genre_ids || []).includes(genreId)
  );

  const rowIds = ["continue", "trending", "top10", "new", "action-row", "scifi"];
  rowIds.forEach(id => {
    const row = document.getElementById(id);
    if (!row) return;
    row.innerHTML = "";
    if (filtered.length === 0) {
      const empty = document.createElement("p");
      empty.style.cssText = "color:var(--muted);font-size:0.85rem;padding:20px 0;";
      empty.textContent = "No titles found in this category.";
      row.appendChild(empty);
    } else {
      filtered.forEach(movie => row.appendChild(createCard(movie)));
    }
  });
}

// ===============================
// SEARCH
// FIX: Added null check for .card-title to prevent crash
// FIX: Searches across all loaded movies, not just rendered cards
// ===============================
function setupSearch() {
  const searchInput = document.getElementById('searchInput');
  searchInput.addEventListener('input', (e) => {
    const term = e.target.value.toLowerCase();
    const allCards = document.querySelectorAll('.card');

    allCards.forEach(card => {
      const title = card.dataset.title || "";
      // If the card is a shimmer, skip it
      if (card.classList.contains('shimmer')) return;
      
      card.style.display = title.includes(term) ? "block" : "none";
    });
  });
}
function setupSearch() {
  const input = document.getElementById("searchInput");
  let searchTimeout;

  input.addEventListener("input", e => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      const query = e.target.value.toLowerCase().trim();

      if (!query) {
        populateRows();
        return;
      }

      const allAvailable = [
        ...allMovies, ...actionMovies, ...scifiMovies, ...newMovies
      ].filter((movie, idx, self) =>
        self.findIndex(m => m.id === movie.id) === idx
      );

      const results = allAvailable.filter(movie =>
        (movie.title || "").toLowerCase().includes(query)
      );

      const rowIds = ["continue", "trending", "top10", "new", "action-row", "scifi"];
      rowIds.forEach(id => {
        const row = document.getElementById(id);
        if (!row) return;
        row.innerHTML = "";
        results.forEach(movie => row.appendChild(createCard(movie)));
      });

    }, 300);
  });
}

// ===============================
// Filter
// ===============================
function filterCategory(element, category) {
  // Update UI active state
  document.querySelectorAll('.category-chip').forEach(c => c.classList.remove('active'));
  element.classList.add('active');

  const genreId = GENRE_MAP[category];
  const trendingRow = document.getElementById('trending');
  const cards = trendingRow.querySelectorAll('.card');

  cards.forEach(card => {
    if (category === 'all') {
      card.style.display = "block";
      return;
    }
    const genres = JSON.parse(card.dataset.genres || "[]");
    card.style.display = genres.includes(genreId) ? "block" : "none";
  });
}
// ===============================
// SCROLL ROW
// ===============================
function scrollRow(id, amount) {
  const row = document.getElementById(id);
  if (row) row.scrollLeft += amount;
}

// ===============================
// NAVBAR SCROLL EFFECT
// ===============================
function setupNavbarScroll() {
  window.addEventListener("scroll", () => {
    document.getElementById("navbar").classList.toggle("scrolled", window.scrollY > 50);
  }, { passive: true });
}

// ===============================
// ADD TO LIST
// ===============================
function addToList() {
  showToast("✔ Added to My List");
}

// ===============================
// TOAST
// ===============================
function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2500);
}

// ===============================
// PARTICLES
// ===============================
function createParticles() {
  const container = document.getElementById("particles");
  if (!container) return;
  for (let i = 0; i < 40; i++) {
    const span = document.createElement("span");
    span.style.left = Math.random() * 100 + "%";
    span.style.animationDuration = (5 + Math.random() * 10) + "s";
    span.style.animationDelay = (Math.random() * 5) + "s";
    container.appendChild(span);
  }
}

// ===============================
// UTILITY
// ===============================
function shuffleArray(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Horizontal Scroll Helper
function scrollRow(id, distance) {
  const row = document.getElementById(id);
  row.scrollBy({ left: distance, behavior: 'smooth' });
}

// UI Feedback
function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3000);
}

// Array Shuffle (for Continue Watching)
function shuffleArray(array) {
  return array.sort(() => Math.random() - 0.5);
}

// Modal Close Utility
function closeModalDirect() {
  document.getElementById("modalOverlay").classList.remove("active");
  document.getElementById("modalTrailer").innerHTML = ""; // Stop the video
}