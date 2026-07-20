const state = {
  dashboard: null,
  reviews: [],
  lastQuestion: null,
  lastAnswer: null,
  overviewFeedbackFilter: null,
  overviewShowAllFeedback: false,
  reviewFilter: 'all',
  resolvedReviewIds: new Set(),
  trendRange: 'week',
  refreshTimer: null
};

const OVERVIEW_FALLBACK_REVIEWS = [
  { title: 'Crashing on startup', text: "Ever since the update, the app won't even open on my iPhone 13. Just a black screen then it closes.", rating: 1, platform: 'iOS 17.1', version: 'v2.4.0', date: 'Recent', sentiment_label: 'Negative', negative_score: 0.96, issue_category: 'Crash' },
  { title: 'Super laggy interface', text: 'The scrolling in the main feed is extremely jerky. It feels like the frame rate dropped significantly.', rating: 2, platform: 'iOS 17.1', version: 'v2.4.0', date: 'Recent', sentiment_label: 'Negative', negative_score: 0.91, issue_category: 'Performance' },
  { title: 'Login loop', text: "Tried logging in three times. It keeps sending me back to the welcome screen.", rating: 1, platform: 'iOS 17', version: 'v2.4.1', date: 'Recent', sentiment_label: 'Negative', negative_score: 0.94, issue_category: 'Login' },
  { title: 'Fast and polished', text: 'The latest version is quick and the new analytics page is easy to use.', rating: 5, platform: 'iOS 16.5', version: 'v2.3.9', date: 'Recent', sentiment_label: 'Positive', positive_score: 0.97, issue_category: 'Other' },
  { title: 'Notifications are useful', text: 'Alerts arrive on time and the app feels reliable.', rating: 4, platform: 'iOS 17', version: 'v2.4.1', date: 'Recent', sentiment_label: 'Positive', positive_score: 0.86, issue_category: 'Notification' }
];

const OVERVIEW_FALLBACK_DASHBOARD = {
  metrics: { total_reviews: 5, average_rating: 2.6, positive_pct: 40, neutral_pct: 0, negative_pct: 60 },
  issue_distribution: { Crash: 1, Login: 1, Performance: 1, Notification: 1, Other: 1 },
  summary_text: 'Sample data is shown while the backend is unavailable. Start the backend to analyze your uploaded reviews.',
  sentiment_over_time: [
    { label: 'Day 1', score: -0.8 }, { label: 'Day 2', score: -0.6 }, { label: 'Day 3', score: -0.9 },
    { label: 'Day 4', score: 0.7 }, { label: 'Day 5', score: 0.5 }
  ],
  top_keywords: []
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function fetchDashboard() {
  const response = await fetch('/api/dashboard');
  if (!response.ok) throw new Error('Failed to load dashboard data');
  const data = await response.json();
  state.dashboard = data;
  return data;
}

async function fetchReviews() {
  const response = await fetch('/api/reviews');
  if (!response.ok) throw new Error('Failed to load reviews');
  const data = await response.json();
  state.reviews = data.reviews;
  return data.reviews;
}

function updateOverviewMetrics(data) {
  const metrics = data.metrics || {};
  const averageRating = Number(metrics.average_rating || 0);
  const positivePct = Number(metrics.positive_pct || 0);
  const negativePct = Number(metrics.negative_pct || 0);
  const totalReviews = Number(metrics.total_reviews || 0);
  const negativeReviews = state.reviews.filter(review => review.sentiment_label === 'Negative');
  const avgRatingEl = document.getElementById('avg-rating-value');
  const positiveEl = document.getElementById('positive-sentiment-value');
  const criticalEl = document.getElementById('critical-alerts-value');
  if (avgRatingEl) avgRatingEl.textContent = averageRating.toFixed(1);
  if (positiveEl) positiveEl.textContent = `${positivePct.toFixed(0)}%`;
  if (criticalEl) criticalEl.textContent = negativeReviews.length;
  renderOverviewRatingStars(averageRating);
  const positiveBar = document.getElementById('positive-sentiment-bar');
  if (positiveBar) positiveBar.style.width = `${Math.max(0, Math.min(100, positivePct))}%`;
  const positiveContext = document.getElementById('positive-sentiment-context');
  if (positiveContext) positiveContext.textContent = `Based on ${totalReviews.toLocaleString()} analyzed review${totalReviews === 1 ? '' : 's'}`;
  const alertsContext = document.getElementById('critical-alerts-context');
  if (alertsContext) alertsContext.textContent = `${negativeReviews.length} negative review${negativeReviews.length === 1 ? '' : 's'} need attention`;
  const impactedUsers = document.getElementById('overview-impacted-users');
  if (impactedUsers) impactedUsers.textContent = `${negativeReviews.length} review${negativeReviews.length === 1 ? '' : 's'}`;
  const crashRateLabel = document.getElementById('overview-crash-rate-label');
  if (crashRateLabel?.nextElementSibling) crashRateLabel.nextElementSibling.textContent = `${negativePct.toFixed(1)}% negative sentiment`;
  const summaryText = data.summary_text || 'AI insights will appear here once analysis completes.';
  const summaryEl = document.getElementById('summary-text');
  if (summaryEl) summaryEl.textContent = summaryText;
}

function renderOverviewRatingStars(rating) {
  const stars = document.getElementById('overview-rating-stars');
  if (!stars) return;
  const rounded = Math.round(Math.max(0, Math.min(5, rating)) * 2) / 2;
  stars.innerHTML = Array.from({ length: 5 }, (_, index) => {
    const difference = rounded - index;
    const icon = difference >= 1 ? 'star' : difference >= 0.5 ? 'star_half' : 'star_outline';
    return `<span class="material-symbols-outlined" style="font-variation-settings: 'FILL' 1;">${icon}</span>`;
  }).join('');
}

function renderOverviewTrend(data) {
  const chart = document.getElementById('overview-trend-chart');
  if (!chart) return;
  const points = (data.sentiment_over_time || []).slice(0, 7);
  if (!points.length) {
    chart.innerHTML = '<p class="text-body-sm text-outline m-auto">No trend data is available yet.</p>';
    return;
  }
  chart.innerHTML = points.map(point => {
    const score = Math.max(-1, Math.min(1, Number(point.score || 0)));
    const positiveHeight = Math.round(((score + 1) / 2) * 100);
    const negativeHeight = 100 - positiveHeight;
    return `<div class="flex-1 flex flex-col items-center gap-2 min-w-0"><div class="w-full bg-surface-container-high rounded-t-sm flex flex-col-reverse overflow-hidden" style="height: 100%" title="${escapeHtml(point.label)}: ${score.toFixed(2)}"><div class="bg-primary/80 transition-all duration-500" style="height: ${positiveHeight}%"></div><div class="bg-error/80 transition-all duration-500" style="height: ${negativeHeight}%"></div></div><span class="text-label-sm text-outline truncate max-w-full">${escapeHtml(point.label)}</span></div>`;
  }).join('');
}

function getOverviewFeedback() {
  const negativeReviews = state.reviews.filter(review => review.sentiment_label === 'Negative');
  if (!state.overviewFeedbackFilter) return negativeReviews;
  return negativeReviews.filter(state.overviewFeedbackFilter);
}

function renderOverviewFeedback() {
  const container = document.getElementById('overview-negative-feedback');
  if (!container) return;
  const reviews = getOverviewFeedback();
  const visibleReviews = state.overviewShowAllFeedback ? reviews : reviews.slice(0, 3);
  if (!visibleReviews.length) {
    container.innerHTML = '<p class="text-body-sm text-outline col-span-full py-6 text-center">No negative feedback matches this view.</p>';
    return;
  }
  container.innerHTML = visibleReviews.map(review => {
    const rating = Math.max(0, Math.min(5, Math.round(Number(review.rating || 0))));
    const stars = '<span class="material-symbols-outlined" style="font-variation-settings: \'FILL\' 1;">star</span>'.repeat(rating) + '<span class="material-symbols-outlined">star_outline</span>'.repeat(5 - rating);
    return `<article class="bg-surface-container-lowest border border-outline-variant rounded-lg p-stack-md flex flex-col transition-all hover:shadow-sm"><div class="flex justify-between items-start mb-2"><div class="flex text-error text-sm">${stars}</div><span class="text-label-sm text-outline">${escapeHtml(review.date || 'Recent')}</span></div><p class="text-on-surface font-semibold mb-1">${escapeHtml(review.title || 'App Store Review')}</p><p class="text-body-sm text-on-surface-variant flex-1 italic">“${escapeHtml(review.text)}”</p><div class="mt-stack-md flex flex-wrap gap-2"><span class="bg-error/10 text-error text-[10px] font-bold px-2 py-0.5 rounded uppercase border border-error/20">${escapeHtml(review.issue_category || 'Other')}</span><span class="bg-surface-container-high text-on-surface-variant text-[10px] font-bold px-2 py-0.5 rounded uppercase">${escapeHtml(review.platform || 'Unknown')}</span><span class="bg-surface-container-high text-on-surface-variant text-[10px] font-bold px-2 py-0.5 rounded uppercase">${escapeHtml(review.version || 'N/A')}</span></div></article>`;
  }).join('');
}

function updateTrendCards(data) {
  const trendAverage = document.getElementById('trend-average-sentiment');
  const trendTotal = document.getElementById('trend-total-reviews');
  const trendIssues = document.getElementById('trend-active-issues');
  const unresolved = document.getElementById('trend-unresolved-count');
  if (trendAverage) trendAverage.textContent = `${Number(data.metrics.positive_pct || 0).toFixed(0)}%`;
  if (trendTotal) trendTotal.textContent = data.metrics.total_reviews;
  if (trendIssues) trendIssues.textContent = Object.values(data.issue_distribution).reduce((acc, cur) => acc + (cur > 0 ? 1 : 0), 0);
  if (unresolved) unresolved.innerHTML = `<span class="material-symbols-outlined text-[14px]">arrow_upward</span> ${state.reviews.filter(review => !review.resolved && review.sentiment_label === 'Negative').length}`;
}

function renderLegacyReviews(reviews) {
  const reviewList = document.getElementById('review-list');
  if (!reviewList) return;
  reviewList.innerHTML = '';
  reviews.slice(0, 6).forEach(review => {
    const card = document.createElement('div');
    card.className = 'bg-surface-container-lowest border border-outline-variant p-stack-lg rounded-lg review-card-hover transition-all duration-200';
    card.innerHTML = `
      <div class="flex justify-between items-start mb-stack-md">
        <div class="flex gap-4 items-center">
          <div class="w-12 h-12 bg-secondary-fixed text-on-secondary-fixed-variant rounded-full flex items-center justify-center font-bold text-headline-sm">${escapeHtml((review.title || 'R').slice(0, 2).toUpperCase())}</div>
          <div>
            <h4 class="font-headline-md text-on-surface text-lg leading-tight">${escapeHtml(review.title || 'App Store Review')}</h4>
            <div class="flex items-center gap-2 mt-1">
              <div class="flex text-amber-400">${'★'.repeat(Math.max(0, Math.min(5, review.rating || 0)))}${'☆'.repeat(Math.max(0, 5 - (review.rating || 0)))}</div>
              <span class="text-on-surface-variant font-label-md">${escapeHtml(review.platform || 'Unknown')}</span>
            </div>
          </div>
        </div>
        <div class="flex gap-2"><span class="px-3 py-1 bg-error-container text-on-error-container rounded-full font-label-sm uppercase flex items-center gap-1"><span class="material-symbols-outlined text-sm">bug_report</span> ${escapeHtml(review.issue_category || 'Other')}</span><span class="px-3 py-1 bg-primary-fixed text-on-primary-fixed-variant rounded-full font-label-sm uppercase flex items-center gap-1"><span class="material-symbols-outlined text-sm">speed</span> ${escapeHtml(review.version || 'N/A')}</span></div>
      </div>
      <p class="text-on-surface text-body-md mb-stack-lg leading-relaxed">${escapeHtml(review.text)}</p>
      <div class="flex justify-between items-center pt-stack-md border-t border-outline-variant"><div class="flex gap-4"><button class="text-primary text-body-sm font-semibold flex items-center gap-1 hover:underline"><span class="material-symbols-outlined text-sm">reply</span> Reply</button><button class="text-on-surface-variant text-body-sm font-semibold flex items-center gap-1 hover:text-on-surface transition-colors"><span class="material-symbols-outlined text-sm">task_alt</span> Resolve</button></div><button class="text-on-surface-variant hover:text-primary transition-colors"><span class="material-symbols-outlined">more_horiz</span></button></div>
    `;
    reviewList.appendChild(card);
  });
}

function renderReviews(reviews) {
  const reviewList = document.getElementById('review-list');
  if (!reviewList) return;
  const filtered = reviews.filter(review => {
    if (state.reviewFilter === 'critical') return review.sentiment_label === 'Negative' || Number(review.rating) <= 2;
    if (state.reviewFilter === 'unresolved') return !review.resolved;
    if (state.reviewFilter === 'feature') return review.issue_category === 'Feature Request';
    return true;
  });
  if (!filtered.length) {
    reviewList.innerHTML = '<div class="bg-surface-container-lowest border border-outline-variant p-stack-lg rounded-lg text-on-surface-variant text-center">No reviews match this filter.</div>';
    return;
  }
  reviewList.innerHTML = filtered.slice(0, 20).map(review => {
    const rating = Math.max(0, Math.min(5, Math.round(Number(review.rating || 0))));
    const stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);
    return `<article class="bg-surface-container-lowest border border-outline-variant p-stack-lg rounded-lg review-card-hover transition-all duration-200"><div class="flex justify-between items-start mb-stack-md"><div class="flex gap-4 items-center"><div class="w-12 h-12 bg-secondary-fixed text-on-secondary-fixed-variant rounded-full flex items-center justify-center font-bold text-headline-sm">${escapeHtml((review.title || 'R').slice(0, 2).toUpperCase())}</div><div><h4 class="font-headline-md text-on-surface text-lg leading-tight">${escapeHtml(review.title || 'App Store Review')}</h4><div class="flex items-center gap-2 mt-1"><span class="text-amber-400">${stars}</span><span class="text-on-surface-variant font-label-md">${escapeHtml(review.platform || 'Unknown')}</span></div></div></div><span class="px-3 py-1 bg-error-container text-on-error-container rounded-full font-label-sm uppercase">${escapeHtml(review.issue_category || 'Other')}</span></div><p class="text-on-surface text-body-md mb-stack-lg leading-relaxed">${escapeHtml(review.text)}</p><div class="flex justify-between items-center pt-stack-md border-t border-outline-variant"><div class="flex gap-4"><button data-action="reply" data-id="${escapeHtml(review.id)}" class="text-primary text-body-sm font-semibold flex items-center gap-1 hover:underline"><span class="material-symbols-outlined text-sm">reply</span> ${review.reply ? 'Edit Reply' : 'Reply'}</button><button data-action="resolve" data-id="${escapeHtml(review.id)}" class="text-on-surface-variant text-body-sm font-semibold flex items-center gap-1 hover:text-on-surface"><span class="material-symbols-outlined text-sm">${review.resolved ? 'check_circle' : 'task_alt'}</span> ${review.resolved ? 'Resolved' : 'Resolve'}</button></div>${review.reply ? '<span class="text-label-sm text-primary">Reply saved</span>' : ''}</div></article>`;
  }).join('');
  reviewList.querySelectorAll('[data-action="reply"]').forEach(button => button.addEventListener('click', () => openReplyModal(reviews.find(item => String(item.id) === button.dataset.id))));
  reviewList.querySelectorAll('[data-action="resolve"]').forEach(button => button.addEventListener('click', () => toggleReviewResolved(reviews.find(item => String(item.id) === button.dataset.id))));
}

async function syncReviewAction(path, payload) {
  const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Unable to save review action.');
  const index = state.reviews.findIndex(item => String(item.id) === String(data.review.id));
  if (index >= 0) state.reviews[index] = data.review;
  renderReviews(state.reviews);
}

function openReplyModal(review) {
  const { overlay, panel } = createModal(`<h3 class="font-headline-md text-headline-md mb-3">Reply to review</h3><p class="text-body-sm text-on-surface-variant mb-3">${escapeHtml(review.title || 'App Store Review')}</p><textarea id="review-reply-message" class="w-full min-h-32 border border-outline-variant rounded-lg p-3" placeholder="Write a helpful response...">${escapeHtml(review.reply || '')}</textarea><div class="flex justify-end gap-2 mt-4"><button id="reply-cancel" class="px-4 py-2 rounded border">Cancel</button><button id="reply-save" class="bg-primary text-white px-4 py-2 rounded">Save Reply</button></div>`, { onOpen: (panel) => {
    panel.querySelector('#reply-cancel').addEventListener('click', () => overlay.remove());
    panel.querySelector('#reply-save').addEventListener('click', async () => {
      const button = panel.querySelector('#reply-save'); const message = panel.querySelector('#review-reply-message').value.trim();
      if (!message) return showOverviewToast('Write a reply before saving.');
      button.disabled = true; button.textContent = 'Saving...';
      try { await syncReviewAction(`/api/reviews/${encodeURIComponent(review.id)}/reply`, { message }); overlay.remove(); showOverviewToast('Reply saved.'); }
      catch (error) { showOverviewToast(error.message); button.disabled = false; button.textContent = 'Save Reply'; }
    });
  }});
}

async function toggleReviewResolved(review) {
  try { await syncReviewAction(`/api/reviews/${encodeURIComponent(review.id)}/resolve`, { resolved: !review.resolved }); showOverviewToast(review.resolved ? 'Review reopened.' : 'Review resolved.'); }
  catch (error) { showOverviewToast(error.message); }
}

function attachReviewFilterHandlers() {
  document.querySelectorAll('[data-review-filter]').forEach(button => {
    if (button.dataset.bound) return;
    button.dataset.bound = 'true';
    button.addEventListener('click', () => {
      state.reviewFilter = button.dataset.reviewFilter;
      document.querySelectorAll('[data-review-filter]').forEach(item => item.classList.toggle('bg-surface-container-lowest', item === button));
      renderReviews(state.reviews);
    });
  });
}

async function loadDashboard() {
  try {
    const dashboardData = await fetchDashboard();
    await fetchReviews();
    renderDashboardData(dashboardData, 'Updated just now');
  } catch (error) {
    console.error(error);
    state.dashboard = OVERVIEW_FALLBACK_DASHBOARD;
    state.reviews = OVERVIEW_FALLBACK_REVIEWS;
    renderDashboardData(OVERVIEW_FALLBACK_DASHBOARD, 'Showing sample data — start the backend to load live reviews.');
    showOverviewToast('The backend is unavailable. Overview controls are using sample data.');
  }
}

function renderDashboardData(dashboardData, updatedMessage) {
  updateOverviewMetrics(dashboardData);
  renderOverviewTrend(dashboardData);
  renderOverviewFeedback();
  updateTrendCards(dashboardData);
  renderReviews(state.reviews);
  renderInsightCards(dashboardData);
  renderTrendChart(dashboardData);
  renderAiSentimentChart(dashboardData);
  const updatedEl = document.getElementById('overview-updated');
  if (updatedEl) updatedEl.textContent = updatedMessage;
}

function renderAiSentimentChart(data) {
  const svg = document.getElementById('ai-sentiment-chart');
  if (!svg) return;
  const points = (data.sentiment_over_time || []).slice(-30);
  if (!points.length) { svg.innerHTML = ''; return; }
  const actual = points.map(point => Math.max(-1, Math.min(1, Number(point.score || 0))));
  const predicted = actual.map((score, index) => {
    const previous = actual[Math.max(0, index - 1)];
    const next = actual[Math.min(actual.length - 1, index + 1)];
    return (previous + score * 2 + next) / 4;
  });
  const pathFor = values => values.map((score, index) => `${index ? 'L' : 'M'} ${(values.length === 1 ? 50 : index / (values.length - 1) * 100).toFixed(2)} ${((1 - score) * 50).toFixed(2)}`).join(' ');
  const grid = [0, 25, 50, 75, 100].map(y => `<line x1="0" x2="100" y1="${y}" y2="${y}" stroke="#E5E5EA" stroke-dasharray="2 2" vector-effect="non-scaling-stroke"/>`).join('');
  svg.innerHTML = `${grid}<path d="${pathFor(predicted)}" fill="none" stroke="#4c4aca" stroke-width="1.5" stroke-dasharray="3 2" vector-effect="non-scaling-stroke"/><path d="${pathFor(actual)}" fill="none" stroke="#0058bc" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
}

function renderInsightCards(data) {
  const list = document.getElementById('insights-list');
  if (!list) return;
  const keywords = data.top_keywords || [];
  const issueCounts = data.issue_distribution || {};
  const topIssue = Object.entries(issueCounts).sort((a, b) => b[1] - a[1])[0] || [null, 0];
  list.innerHTML = `
    <div class="glass-card p-stack-lg rounded-xl flex flex-col hover:border-primary/30 transition-all group">
      <div class="flex items-start justify-between mb-stack-md"><div class="w-12 h-12 bg-primary-fixed/30 text-primary rounded-lg flex items-center justify-center"><span class="material-symbols-outlined">insights</span></div><span class="bg-error-container text-on-error-container px-stack-sm py-0.5 rounded-full font-label-sm text-label-sm">AI Driven</span></div>
      <h4 class="font-headline-sm text-[18px] font-bold mb-stack-sm">Top Topics</h4>
      <p class="font-body-sm text-body-sm text-on-surface-variant mb-stack-lg flex-1">${escapeHtml(keywords.slice(0, 5).join(', '))}</p>
      <a class="flex items-center gap-stack-xs text-primary font-label-md text-label-md group-hover:gap-stack-sm transition-all" href="#">View Evidence <span class="material-symbols-outlined text-[16px]">open_in_new</span></a>
    </div>
    <div class="glass-card p-stack-lg rounded-xl flex flex-col hover:border-primary/30 transition-all group">
      <div class="flex items-start justify-between mb-stack-md"><div class="w-12 h-12 bg-secondary-fixed/30 text-secondary rounded-lg flex items-center justify-center"><span class="material-symbols-outlined">analytics</span></div><span class="bg-surface-container-highest text-on-surface-variant px-stack-sm py-0.5 rounded-full font-label-sm text-label-sm">Trending</span></div>
      <h4 class="font-headline-sm text-[18px] font-bold mb-stack-sm">Top Issue</h4>
      <p class="font-body-sm text-body-sm text-on-surface-variant mb-stack-lg flex-1">${topIssue[0] || 'N/A'} with ${topIssue[1]} occurrences.</p>
      <a class="flex items-center gap-stack-xs text-primary font-label-md text-label-md group-hover:gap-stack-sm transition-all" href="#">Explore Issues <span class="material-symbols-outlined text-[16px]">open_in_new</span></a>
    </div>
    <div class="glass-card p-stack-lg rounded-xl flex flex-col hover:border-primary/30 transition-all group">
      <div class="flex items-start justify-between mb-stack-md"><div class="w-12 h-12 bg-tertiary-fixed/30 text-tertiary rounded-lg flex items-center justify-center"><span class="material-symbols-outlined">feedback</span></div><span class="bg-error-container text-on-error-container px-stack-sm py-0.5 rounded-full font-label-sm text-label-sm">Actionable</span></div>
      <h4 class="font-headline-sm text-[18px] font-bold mb-stack-sm">Suggested Improvements</h4>
      <p class="font-body-sm text-body-sm text-on-surface-variant mb-stack-lg flex-1">Improve ${escapeHtml(keywords[0] || 'user experience')} and reduce ${escapeHtml(topIssue[0] ? topIssue[0].toLowerCase() : 'critical')} friction in future releases.</p>
      <a class="flex items-center gap-stack-xs text-primary font-label-md text-label-md group-hover:gap-stack-sm transition-all" href="#">Build Roadmap <span class="material-symbols-outlined text-[16px]">open_in_new</span></a>
    </div>
  `;
}

function renderTrendChart(data) {
  const container = document.getElementById('trend-chart-container');
  if (!container) return;
  const rawPoints = data.sentiment_over_time || [];
  const count = state.trendRange === 'day' ? Math.min(rawPoints.length, 7) : state.trendRange === 'week' ? Math.min(rawPoints.length, 5) : Math.min(rawPoints.length, 3);
  const points = rawPoints.slice(0, count);
  if (!points.length) return;
  container.innerHTML = `<div class="grid gap-3 h-full items-end" style="grid-template-columns: repeat(${points.length}, minmax(0, 1fr))"></div>`;
  const grid = container.querySelector('div');
  points.forEach(point => {
    const bar = document.createElement('div');
    const height = Math.max(10, Math.min(100, Math.round((point.score + 1) * 40)));
    bar.className = `${point.score < 0 ? 'bg-error' : 'bg-primary'} rounded-t-lg transition-all`;
    bar.style.height = `${height}%`;
    bar.title = `${point.label}: ${point.score.toFixed(2)}`;
    grid.appendChild(bar);
  });
  renderTrendDetails();
}

function renderTrendDetails() {
  const datedReviews = state.reviews.filter(review => review.date && !Number.isNaN(new Date(review.date).getTime()));
  const volume = document.getElementById('trend-volume-chart');
  const labels = document.getElementById('trend-volume-labels');
  const insight = document.getElementById('trend-volume-insight');
  if (volume && labels) {
    const buckets = {};
    datedReviews.forEach(review => { const label = new Date(review.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); buckets[label] = (buckets[label] || 0) + 1; });
    const points = Object.entries(buckets).slice(-7);
    const max = Math.max(...points.map(([, value]) => value), 1);
    volume.innerHTML = points.length ? points.map(([label, value]) => `<div class="group relative flex-1 h-full flex items-end"><div title="${escapeHtml(label)}: ${value} review${value === 1 ? '' : 's'}" class="w-full bg-primary/30 rounded-t-sm hover:bg-primary transition-all" style="height:${Math.max(8, Math.round(value / max * 100))}%"></div><span class="absolute -top-6 left-1/2 -translate-x-1/2 text-[10px] opacity-0 group-hover:opacity-100">${value}</span></div>`).join('') : '<p class="m-auto text-on-surface-variant">No dated reviews available.</p>';
    labels.innerHTML = points.map(([label]) => `<span class="truncate">${escapeHtml(label)}</span>`).join('');
    if (insight) {
      if (points.length) { const [peakLabel, peak] = points.reduce((best, point) => point[1] > best[1] ? point : best); insight.innerHTML = `<span class="material-symbols-outlined text-[20px]">lightbulb</span><strong>Insight:</strong> ${peakLabel} has the highest review volume (${peak} review${peak === 1 ? '' : 's'}).`; }
      else insight.innerHTML = '<span class="material-symbols-outlined text-[20px]">lightbulb</span><strong>Insight:</strong> Upload reviews with dates to see volume trends.';
    }
  }
  const milestones = document.getElementById('trend-milestones');
  if (milestones) {
    const groups = {};
    state.reviews.forEach(review => { const key = review.version || 'Unspecified version'; (groups[key] ||= []).push(review); });
    const items = Object.entries(groups).slice(0, 5);
    milestones.innerHTML = items.map(([version, reviews]) => {
      const score = reviews.reduce((sum, review) => sum + Number(review.positive_score || 0) - Number(review.negative_score || 0), 0) / reviews.length;
      const tone = score > 0.05 ? 'primary' : score < -0.05 ? 'error' : 'outline'; const icon = score > 0.05 ? 'trending_up' : score < -0.05 ? 'trending_down' : 'horizontal_rule';
      const date = reviews.map(review => review.date).filter(Boolean).sort().at(-1) || 'Date unavailable';
      return `<div class="relative pl-10"><div class="absolute left-[10px] top-2 w-1.5 h-1.5 rounded-full bg-${tone} z-10"></div><div class="bg-surface-container-low p-stack-md rounded-lg"><div class="flex justify-between items-start mb-2"><span class="font-label-md font-bold text-${tone}">Version ${escapeHtml(version)}</span><span class="font-label-sm text-on-surface-variant">${escapeHtml(date)}</span></div><p class="font-body-sm text-on-surface">${reviews.length} review${reviews.length === 1 ? '' : 's'} analyzed for this release.</p><div class="mt-3 flex items-center gap-2"><span class="material-symbols-outlined text-${tone} text-[18px]">${icon}</span><span class="font-label-sm text-on-surface-variant">${score >= 0 ? '+' : ''}${score.toFixed(2)} sentiment signal</span></div></div></div>`;
    }).join('') || '<p class="text-on-surface-variant">No version information is available.</p>';
  }
}

function attachTrendRangeHandlers() {
  document.querySelectorAll('[data-trend-range]').forEach(button => {
    if (button.dataset.bound) return;
    button.dataset.bound = 'true';
    button.addEventListener('click', () => {
      state.trendRange = button.dataset.trendRange;
      document.querySelectorAll('[data-trend-range]').forEach(item => { const active = item === button; item.classList.toggle('bg-primary', active); item.classList.toggle('text-white', active); item.classList.toggle('bg-surface-container', !active); });
      renderTrendChart(state.dashboard || {});
    });
  });
}

async function askInsight(question) {
  const response = await fetch('/api/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question })
  });
  const result = await response.json();
  return result;
}

async function uploadReviews(file) {
  const formData = new FormData();
  formData.append('file', file);
  const response = await fetch('/api/upload', {
    method: 'POST',
    body: formData
  });
  return response.json();
}

function renderInsightResponse(answer, retrieved) {
  const responseEl = document.getElementById('insight-response');
  if (!responseEl) return;
  responseEl.innerHTML = `
    <div class="bg-surface-container-lowest border border-outline-variant rounded-xl p-stack-lg mb-stack-lg">
      <h4 class="font-headline-md text-headline-md mb-stack-md">AI Answer</h4>
      <p class="text-body-md text-on-surface leading-relaxed">${escapeHtml(answer)}</p>
    </div>
    <div class="bg-surface-container-lowest border border-outline-variant rounded-xl p-stack-lg">
      <h4 class="font-headline-md text-headline-md mb-stack-md">Retrieved Reviews</h4>
      <ul class="space-y-stack-md">
        ${retrieved.map(item => `<li class="border border-outline-variant rounded-lg p-stack-md"><p class="font-semibold">${escapeHtml(item.metadata.version || 'Version N/A')} • ${escapeHtml(item.metadata.device || '')}</p><p class="text-body-sm text-on-surface-variant mt-2">${escapeHtml(item.text)}</p></li>`).join('')}
      </ul>
    </div>
  `;
}

function showOverviewToast(message) {
  let toast = document.getElementById('overview-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'overview-toast';
    toast.className = 'fixed bottom-6 right-6 z-50 max-w-sm rounded-lg bg-on-surface px-4 py-3 text-sm text-surface shadow-lg transition-opacity';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.remove('opacity-0');
  clearTimeout(showOverviewToast.timeout);
  showOverviewToast.timeout = setTimeout(() => toast.classList.add('opacity-0'), 3500);
}

function applyOverviewFeedbackFilter(filter, message) {
  state.overviewFeedbackFilter = filter;
  state.overviewShowAllFeedback = false;
  renderOverviewFeedback();
  document.getElementById('overview-negative-feedback')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  showOverviewToast(message);
}

function attachOverviewHandlers() {
  const assignButton = document.getElementById('assign-dev-team-button');
  if (assignButton && !assignButton.dataset.bound) {
    assignButton.dataset.bound = 'true';
    assignButton.addEventListener('click', () => {
      assignButton.disabled = true;
      assignButton.classList.add('opacity-70', 'cursor-not-allowed');
      assignButton.innerHTML = '<span class="material-symbols-outlined text-[18px]">task_alt</span> Assigned to Dev Team';
      showOverviewToast('The current negative-feedback alert was assigned to the development team.');
    });
  }

  const logsButton = document.getElementById('view-full-logs-button');
  if (logsButton && !logsButton.dataset.bound) {
    logsButton.dataset.bound = 'true';
    logsButton.addEventListener('click', () => {
      state.overviewFeedbackFilter = null;
      state.overviewShowAllFeedback = true;
      renderOverviewFeedback();
      document.getElementById('overview-negative-feedback')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      showOverviewToast('Showing all negative feedback.');
    });
  }

  const versionButton = document.getElementById('overview-version-filter');
  if (versionButton && !versionButton.dataset.bound) {
    versionButton.dataset.bound = 'true';
    versionButton.addEventListener('click', () => {
      const versions = [...new Set(state.reviews.map(review => review.version).filter(Boolean))];
      const selected = window.prompt(`Filter negative feedback by version:\n${versions.join(', ')}`);
      if (selected === null) return;
      const value = selected.trim().toLowerCase();
      applyOverviewFeedbackFilter(review => !value || (review.version || '').toLowerCase() === value, value ? `Showing negative feedback for version ${selected.trim()}.` : 'Version filter cleared.');
    });
  }

  const iosButton = document.getElementById('overview-ios-filter');
  if (iosButton && !iosButton.dataset.bound) {
    iosButton.dataset.bound = 'true';
    iosButton.addEventListener('click', () => applyOverviewFeedbackFilter(review => /ios/i.test(review.platform || ''), 'Showing negative feedback from iOS users.'));
  }

  const unresolvedButton = document.getElementById('overview-unresolved-filter');
  if (unresolvedButton && !unresolvedButton.dataset.bound) {
    unresolvedButton.dataset.bound = 'true';
    unresolvedButton.addEventListener('click', () => applyOverviewFeedbackFilter(() => true, 'Showing unresolved negative feedback.'));
  }

  const exportButton = document.getElementById('overview-export-report');
  if (exportButton && !exportButton.dataset.bound) {
    exportButton.dataset.bound = 'true';
    exportButton.addEventListener('click', () => {
      showOverviewToast('Use the print dialog to save this overview as a PDF.');
      window.print();
    });
  }

  const viewAllButton = document.getElementById('overview-view-all-feedback');
  if (viewAllButton && !viewAllButton.dataset.bound) {
    viewAllButton.dataset.bound = 'true';
    viewAllButton.addEventListener('click', () => {
      state.overviewFeedbackFilter = null;
      state.overviewShowAllFeedback = true;
      renderOverviewFeedback();
      showOverviewToast('Showing all negative feedback.');
    });
  }
}

function attachInsightHandler() {
  const button = document.getElementById('generate-insight-button');
  const input = document.getElementById('insight-query-input');
  const uploadButton = document.getElementById('upload-reviews-button');
  const uploadInput = document.getElementById('review-upload-input');
  const uploadStatus = document.getElementById('upload-status');

  if (uploadButton && uploadInput) {
    uploadButton.addEventListener('click', () => uploadInput.click());
    uploadInput.addEventListener('change', async (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      if (uploadStatus) uploadStatus.textContent = 'Uploading...';
      try {
        const result = await uploadReviews(file);
        if (result.message) {
          uploadStatus.textContent = result.message;
          await loadDashboard();
        }
      } catch (error) {
        console.error(error);
        if (uploadStatus) uploadStatus.textContent = 'Upload failed. Check console.';
      }
    });
  }

  if (!button || !input) return;
  button.addEventListener('click', async () => {
    const question = input.value.trim();
    if (!question) return;
    button.disabled = true;
    button.textContent = 'Generating...';
    try {
      const result = await askInsight(question);
      if (result.answer) {
        renderInsightResponse(result.answer, result.retrieved_reviews || []);
      }
    } catch (error) {
      console.error(error);
    } finally {
      button.disabled = false;
      button.innerHTML = 'Generate Insight <span class="material-symbols-outlined text-[18px]">arrow_forward</span>';
    }
  });
}

window.loadDashboardView = async function (view) {
  if (view === 'overview' || view === 'reviews' || view === 'trends') {
    await loadDashboard();
  }
  if (view === 'ai-insights') {
    attachInsightHandler();
  }
};

window.addEventListener('DOMContentLoaded', async () => {
  attachInsightHandler();
  attachOverviewHandlers();
  attachReviewFilterHandlers();
  attachTrendRangeHandlers();
  await loadDashboard();
});

// ---- Additional UI controls: Settings, Notifications, Profile, Help, Search ----

function debounce(fn, wait) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
}

function createModal(contentHtml, opts = {}) {
  const overlay = document.createElement('div');
  overlay.className = 'fixed inset-0 bg-black/40 z-50 flex items-start justify-center p-6';
  const panel = document.createElement('div');
  panel.className = 'max-w-2xl w-full bg-surface-container-lowest border border-outline-variant rounded-xl p-6';
  panel.innerHTML = contentHtml;
  overlay.appendChild(panel);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  document.body.appendChild(overlay);
  if (opts.onOpen) opts.onOpen(panel, overlay);
  return { overlay, panel };
}

function createDropdown(anchor, html) {
  const rect = anchor.getBoundingClientRect();
  const dd = document.createElement('div');
  dd.className = 'absolute z-50 mt-2 right-0 bg-surface-container-lowest border border-outline-variant rounded-lg p-3 shadow-lg w-80';
  dd.style.top = `${rect.bottom + window.scrollY + 8}px`;
  dd.style.left = `${rect.right + window.scrollX - 320}px`;
  dd.innerHTML = html;
  document.body.appendChild(dd);
  function remove() { dd.remove(); window.removeEventListener('click', outside); }
  function outside(e) { if (!dd.contains(e.target) && e.target !== anchor) remove(); }
  setTimeout(() => window.addEventListener('click', outside));
  return { dd, remove };
}

async function openNotifications(anchor) {
  try {
    const res = await fetch('/api/notifications');
    const data = await res.json();
    const items = (data.notifications || []).map(n => `<div class="flex items-center justify-between p-2 ${n.read ? 'opacity-60' : ''}"><div><div class="font-semibold">${n.title}</div><div class="text-xs text-on-surface-variant">${n.time}</div></div><button data-id="${n.id}" class="text-primary text-xs">Mark read</button></div>`).join('');
    const { dd, remove } = createDropdown(anchor, `<div class="space-y-2">${items || '<div class="text-on-surface-variant">No notifications</div>'}</div>`);
    dd.querySelectorAll('button[data-id]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const id = Number(btn.getAttribute('data-id'));
        await fetch('/api/notifications/mark_read', { method: 'POST', headers: { 'Content-Type':'application/json'}, body: JSON.stringify({ id }) });
        remove();
        openNotifications(anchor);
      });
    });
  } catch (err) { console.error(err); }
}

async function openSettingsModal() {
  try {
    const res = await fetch('/api/settings');
    const settings = await res.json();
    const html = `
      <h3 class="font-headline-md text-headline-md mb-4">Application Settings</h3>
      <div class="space-y-4">
        <label class="flex items-center gap-3"><input id="setting-notifications" type="checkbox" ${settings.notifications_enabled ? 'checked' : ''}/> Enable Notifications</label>
        <label class="flex items-center gap-3">Refresh Interval (15–3600s): <input id="setting-refresh" min="15" max="3600" type="number" class="ml-auto w-24 border rounded px-2 py-1" value="${settings.refresh_interval_seconds}"/></label>
        <label class="flex items-center gap-3">Theme: <select id="setting-theme" class="ml-auto border rounded px-2 py-1"><option value="light">Light</option><option value="dark">Dark</option></select></label>
        <label class="flex items-center gap-3"><input id="setting-reduce-motion" type="checkbox" ${settings.reduce_motion ? 'checked' : ''}/> Reduce chart and interface motion</label>
        <p id="settings-status" class="text-sm text-on-surface-variant"></p>
        <div class="flex justify-between gap-2"><button id="settings-reset" class="px-4 py-2 rounded border text-error">Reset defaults</button><div class="flex gap-2"><button id="settings-cancel" class="px-4 py-2 rounded border">Cancel</button><button id="settings-save" class="bg-primary text-white px-4 py-2 rounded">Save</button></div></div>
      </div>`;
    const { overlay, panel } = createModal(html, { onOpen: (panel) => {
      panel.querySelector('#setting-theme').value = settings.theme || 'light';
      const preview = () => applyVisualSettings({ theme: panel.querySelector('#setting-theme').value, reduce_motion: panel.querySelector('#setting-reduce-motion').checked });
      panel.querySelector('#setting-theme').addEventListener('change', preview);
      panel.querySelector('#setting-reduce-motion').addEventListener('change', preview);
      panel.querySelector('#settings-cancel').addEventListener('click', () => { applySettings(settings); overlay.remove(); });
      panel.querySelector('#settings-reset').addEventListener('click', async () => {
        const response = await fetch('/api/settings', { method: 'DELETE' }); const defaults = await response.json();
        applySettings(defaults); overlay.remove(); showOverviewToast('Settings reset to defaults.');
      });
      panel.querySelector('#settings-save').addEventListener('click', async () => {
        const payload = {
          notifications_enabled: !!panel.querySelector('#setting-notifications').checked,
          refresh_interval_seconds: Number(panel.querySelector('#setting-refresh').value),
          theme: panel.querySelector('#setting-theme').value,
          reduce_motion: !!panel.querySelector('#setting-reduce-motion').checked
        };
        const response = await fetch('/api/settings', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(payload) });
        const saved = await response.json();
        if (!response.ok) { panel.querySelector('#settings-status').textContent = saved.error || 'Unable to save settings.'; return; }
        applySettings(saved);
        overlay.remove();
        showOverviewToast('Settings saved.');
      });
    }});
  } catch (err) { console.error(err); }
}

function applySettings(settings) {
  applyVisualSettings(settings);
  document.body.style.colorScheme = settings.theme === 'dark' ? 'dark' : 'light';
  if (state.refreshTimer) clearInterval(state.refreshTimer);
  const interval = Math.max(15, Number(settings.refresh_interval_seconds) || 60) * 1000;
  state.refreshTimer = setInterval(() => loadDashboard(), interval);
}

function applyVisualSettings(settings) {
  const dark = settings.theme === 'dark';
  document.documentElement.classList.toggle('dark', dark);
  document.body.classList.toggle('dashboard-dark', dark);
  document.body.classList.toggle('reduce-motion', !!settings.reduce_motion);
}

function openHelpModal() {
  const html = `
    <h3 class="font-headline-md text-headline-md mb-2">Support</h3><p class="text-body-sm text-on-surface-variant mb-4">Describe the issue and we’ll create a support request.</p>
    <div class="space-y-3"><input id="support-subject" class="w-full border rounded p-2" placeholder="Subject"/><textarea id="support-message" class="w-full min-h-28 border rounded p-2" placeholder="How can we help?"></textarea><p id="support-status" class="text-sm text-on-surface-variant"></p><div class="flex justify-end gap-2"><button id="help-close" class="px-4 py-2 rounded border">Close</button><button id="support-submit" class="bg-primary text-white px-4 py-2 rounded">Send request</button></div></div>`;
  const { overlay, panel } = createModal(html, { onOpen: (panel, overlay) => {
    panel.querySelector('#help-close').addEventListener('click', () => overlay.remove());
    panel.querySelector('#support-submit').addEventListener('click', async () => {
      const subject = panel.querySelector('#support-subject').value.trim(); const message = panel.querySelector('#support-message').value.trim(); const status = panel.querySelector('#support-status');
      const response = await fetch('/api/support/tickets', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ subject, message }) }); const data = await response.json();
      status.textContent = response.ok ? `Request #${data.ticket.id} created.` : data.error;
      if (response.ok) showOverviewToast('Support request sent.');
    });
  }});
}

async function openAdminConsole() {
  const response = await fetch('/api/admin/overview');
  const data = await response.json();
  const rows = (data.unresolved_reviews || []).slice(0, 20).map(review => `<li class="flex justify-between gap-3 border-b py-2"><span>${escapeHtml(review.title || 'Review')} <small class="text-on-surface-variant">${escapeHtml(review.issue_category || '')}</small></span><button data-admin-resolve="${escapeHtml(review.id)}" class="text-primary text-sm">Resolve</button></li>`).join('') || '<li>No unresolved reviews.</li>';
  const { panel } = createModal(`<h3 class="font-headline-md text-headline-md mb-1">Admin Console</h3><p class="text-sm text-on-surface-variant mb-4">${escapeHtml(data.profile.name)} · ${escapeHtml(data.profile.role)}</p><div class="grid grid-cols-3 gap-3 mb-4"><div class="border rounded p-3"><b>${data.total_reviews}</b><br/><small>Reviews</small></div><div class="border rounded p-3"><b>${data.unresolved_reviews.length}</b><br/><small>Unresolved</small></div><div class="border rounded p-3"><b>${data.open_support_tickets}</b><br/><small>Open tickets</small></div></div><h4 class="font-semibold mb-2">Unresolved reviews</h4><ul>${rows}</ul>`, { onOpen: (panel) => {
    panel.querySelectorAll('[data-admin-resolve]').forEach(button => button.addEventListener('click', async () => { await syncReviewAction(`/api/reviews/${encodeURIComponent(button.dataset.adminResolve)}/resolve`, { resolved: true }); button.closest('li').remove(); showOverviewToast('Review resolved.'); }));
  }});
}

async function openProfileMenu(anchor) {
  try {
    const res = await fetch('/api/profile');
    const profile = await res.json();
    const html = `
      <div class="flex items-center gap-3"><img src="${profile.avatar}" class="w-10 h-10 rounded-full"/><div><div class="font-semibold">${profile.name}</div><div class="text-xs text-on-surface-variant">${profile.email}</div></div></div>
      <div class="mt-3 border-t pt-2"><button id="profile-open" class="w-full text-left py-2">Profile</button><button id="profile-admin" class="w-full text-left py-2">Admin</button><button id="profile-logout" class="w-full text-left py-2">Logout</button></div>
    `;
    const { dd, remove } = createDropdown(anchor, html);
    dd.querySelector('#profile-open').addEventListener('click', () => {
      remove();
      openProfileModal(profile);
    });
    dd.querySelector('#profile-admin').addEventListener('click', () => {
      remove();
      openAdminConsole();
    });
    dd.querySelector('#profile-logout').addEventListener('click', () => { remove(); alert('Logged out (placeholder)'); });
  } catch (err) { console.error(err); }
}

function openProfileModal(profile) {
  const html = `
    <h3 class="font-headline-md text-headline-md mb-4">Profile</h3>
    <div class="space-y-3"><label>Name: <input id="profile-name" class="border rounded px-2 py-1 w-full" value="${profile.name}"/></label><label>Email: <input id="profile-email" class="border rounded px-2 py-1 w-full" value="${profile.email}"/></label></div>
    <div class="flex justify-end gap-2 mt-4"><button id="profile-save" class="bg-primary text-white px-4 py-2 rounded">Save</button><button id="profile-cancel" class="px-4 py-2 rounded border">Cancel</button></div>
  `;
  const { overlay, panel } = createModal(html, { onOpen: (panel) => {
    panel.querySelector('#profile-cancel').addEventListener('click', () => overlay.remove());
    panel.querySelector('#profile-save').addEventListener('click', async () => {
      const payload = { name: panel.querySelector('#profile-name').value, email: panel.querySelector('#profile-email').value };
      await fetch('/api/profile', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(payload) });
      overlay.remove();
    });
  }});
}

function attachGlobalUIHandlers() {
  // Search input
  const searchInput = document.querySelector('header input[type="text"]');
  if (searchInput) {
    const handler = debounce(async (e) => {
      const q = e.target.value.trim();
      if (!q) {
        renderReviews(state.reviews);
        return;
      }
      try {
        const res = await fetch('/api/search', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ query: q }) });
        const data = await res.json();
        const reviewsLink = document.querySelector('[data-nav-link="reviews"]');
        if (reviewsLink && document.body.dataset.activeView !== 'reviews') reviewsLink.click();
        setTimeout(() => {
          const title = document.getElementById('review-title');
          if (title) title.textContent = `Search results for “${q}”`;
          renderReviews(data.results || []);
        }, 0);
      } catch (err) { console.error(err); }
    }, 300);
    searchInput.addEventListener('input', handler);
  }

  // Header buttons: notifications and settings
  document.querySelectorAll('header button').forEach(btn => {
    const icon = btn.querySelector('.material-symbols-outlined');
    if (!icon) return;
    const name = (icon.textContent || '').trim().toLowerCase();
    if (name === 'notifications') {
      btn.addEventListener('click', (e) => { e.stopPropagation(); openNotifications(btn); });
    }
    if (name === 'settings') {
      btn.addEventListener('click', (e) => { e.stopPropagation(); openSettingsModal(); });
    }
  });

  document.querySelectorAll('[data-admin-access]').forEach(button => {
    if (button.dataset.bound) return;
    button.dataset.bound = 'true';
    button.addEventListener('click', openAdminConsole);
  });

  // Sidebar support link -> help modal
  document.querySelectorAll('aside a').forEach(a => {
    const icon = a.querySelector('.material-symbols-outlined');
    if (icon && (icon.textContent || '').trim().toLowerCase() === 'help') {
      a.addEventListener('click', (e) => { e.preventDefault(); openHelpModal(); });
    }
    if (icon && (icon.textContent || '').trim().toLowerCase() === 'settings') {
      a.addEventListener('click', (e) => { e.preventDefault(); openSettingsModal(); });
    }
  });
  fetch('/api/settings').then(res => res.ok ? res.json() : null).then(settings => { if (settings) applySettings(settings); }).catch(() => {});
}

// attach global handlers after DOM ready
window.addEventListener('DOMContentLoaded', () => { attachGlobalUIHandlers(); });
