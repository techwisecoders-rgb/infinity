/* Inline application script extracted from the supplied infinity.html. */
// ── SOCIAL INTERACTIONS (PERSISTENT + API SYNCED) ──
        let activeCommentPost = null;
        let activeCommentButton = null;
        let activeShareButton = null;
        let postCommentSort = 'recent';
        const postCommentsByKey = new Map();
        const SOCIAL_STORAGE_KEY = 'infinity_social_state_v1';
        const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

        function getCurrentAuthorInfo() {
            try {
                const raw = localStorage.getItem('userData');
                if (raw) {
                    const parsed = JSON.parse(raw);
                    const profile = parsed?.profile;
                    if (profile) {
                        const name = profile.display_name || profile.username || 'User';
                        const initial = String(name).replace(/^(?:♾️|♾|∞|@)+/u, '').trim().charAt(0).toUpperCase() || 'U';
                        return {
                            id: profile.id ? String(profile.id) : '',
                            name,
                            initial,
                            avatarUrl: profile.avatar_url || ''
                        };
                    }
                }
            } catch {}
            return { id: '', name: 'Visitor', initial: 'V', avatarUrl: '' };
        }

        function loadSocialStore() {
            try {
                const raw = localStorage.getItem(SOCIAL_STORAGE_KEY);
                return raw ? JSON.parse(raw) : { posts: {}, follows: {} };
            } catch {
                return { posts: {}, follows: {} };
            }
        }

        function saveSocialStore(store) {
            try {
                localStorage.setItem(SOCIAL_STORAGE_KEY, JSON.stringify(store));
            } catch (err) {
                console.warn('Could not save social state:', err);
            }
        }

        function getPostKey(post) {
            if (!post) return null;
            if (post.dataset.postId) return post.dataset.postId;
            if (post.dataset.postKey) return post.dataset.postKey;
            const allCards = Array.from(document.querySelectorAll('.social-post-card'));
            const index = allCards.indexOf(post);
            const author = (post.querySelector('.post-author-info h4')?.textContent || '').trim().slice(0, 24);
            const snippet = (post.querySelector('.post-text')?.textContent || '').trim().slice(0, 32);
            const key = `card_${index >= 0 ? index : 0}_${author}_${snippet}`.replace(/\s+/g, '_');
            post.dataset.postKey = key;
            return key;
        }

        function parseActionCount(text) {
            const raw = String(text || '0').trim();
            const match = raw.match(/^(\d+(?:\.\d+)?)([KMB])?$/i);
            if (!match) return parseInt(raw, 10) || 0;
            const num = parseFloat(match[1]);
            const suffix = (match[2] || '').toUpperCase();
            if (suffix === 'K') return Math.round(num * 1000);
            if (suffix === 'M') return Math.round(num * 1000000);
            if (suffix === 'B') return Math.round(num * 1000000000);
            return Math.round(num);
        }

        function formatCommentCount(value) {
            const safe = Math.max(0, Number(value) || 0);
            if (safe >= 1000000) return `${(safe / 1000000).toFixed(safe % 1000000 ? 1 : 0).replace(/\.0$/, '')}M`;
            if (safe >= 1000) return `${(safe / 1000).toFixed(safe % 1000 ? 1 : 0).replace(/\.0$/, '')}K`;
            return String(safe);
        }

        function countCommentsRecursive(list) {
            if (!Array.isArray(list)) return 0;
            let total = 0;
            for (const c of list) {
                total += 1;
                if (Array.isArray(c.replies) && c.replies.length > 0) {
                    total += countCommentsRecursive(c.replies);
                }
            }
            return total;
        }

        function syncPostCommentCount(post, totalCount) {
            if (!post) return;
            const safeCount = Math.max(0, Number(totalCount) || 0);
            const formatted = formatCommentCount(safeCount);
            const countHeading = document.getElementById('postCommentsCount');
            if (countHeading && activeCommentPost === post) {
                countHeading.textContent = `${formatted} ${safeCount === 1 ? 'Comment' : 'Comments'}`;
            }
            const updateCardButton = (card) => {
                if (!card) return;
                const btn = getPostCommentButton(card);
                const countEl = btn?.querySelector('.action-count');
                if (countEl) countEl.textContent = formatted;
            };
            updateCardButton(post);
            if (activeCommentButton && activeCommentPost === post) {
                const btnCountEl = activeCommentButton.querySelector('.action-count');
                if (btnCountEl) btnCountEl.textContent = formatted;
            }
            const previewCard = document.querySelector('#postCommentsPreview .social-post-card');
            if (previewCard && activeCommentPost === post) {
                updateCardButton(previewCard);
            }
            const postId = post.dataset?.postId;
            if (postId && UUID_REGEX.test(postId)) {
                document.querySelectorAll(`.social-post-card[data-post-id="${postId}"]`).forEach(updateCardButton);
            }
        }

        function getPostComments(post) {
            const key = getPostKey(post);
            if (!key) return [];
            if (!postCommentsByKey.has(key)) {
                const store = loadSocialStore();
                const saved = store.posts?.[key]?.comments;
                postCommentsByKey.set(key, Array.isArray(saved) ? saved : []);
            }
            return postCommentsByKey.get(key);
        }

        function persistPostComments(post) {
            const key = getPostKey(post);
            if (!key) return;
            const store = loadSocialStore();
            store.posts[key] = store.posts[key] || {};
            store.posts[key].comments = getPostComments(post);
            const commentBtn = getPostCommentButton(post);
            const countEl = commentBtn?.querySelector('.action-count');
            if (countEl) {
                store.posts[key].commentCount = countEl.textContent.trim();
            }
            saveSocialStore(store);
        }

        function getPostCommentButton(post) {
            return Array.from(post.querySelectorAll('.action-group-left .action-btn'))
                .find(button => button.querySelector('i.fa-comment')) || null;
        }

        function requireRegistrationForPostAction() {
            const identity = typeof getActiveAccountIdentity === 'function' ? getActiveAccountIdentity() : null;
            if (identity && identity.id) return true;
            window.location.href = '/login?type=personal&register=true';
            return false;
        }

        async function openPostComments(post, commentButton = null, options = null) {
            const isPublicLinkView = Boolean(options && options.publicView);
            if (!isPublicLinkView && !requireRegistrationForPostAction()) return;
            if (!post || !post.classList.contains('social-post-card')) return;

            activeCommentPost = post;
            activeCommentButton = commentButton || getPostCommentButton(post);

            const preview = document.getElementById('postCommentsPreview');
            preview.replaceChildren();
            const postCopy = post.cloneNode(true);
            postCopy.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
            postCopy.querySelectorAll('.post-actions button').forEach((button, idx) => { button.addEventListener('click', (ev) => { ev.stopPropagation(); const origBtns = post.querySelectorAll('.post-actions button'); if (origBtns[idx]) origBtns[idx].click(); }); });
            preview.appendChild(postCopy);

            const count = activeCommentButton?.querySelector('.action-count')?.textContent.trim() || '0';
            document.getElementById('postCommentsCount').textContent = `${count} Comments`;
            document.getElementById('postCommentsSortLabel').textContent = 'Sort by';
            postCommentSort = 'recent';

            const currentAuthor = getCurrentAuthorInfo();
            const currentAvatarEl = document.getElementById('postCommentsCurrentAvatar');
            if (currentAvatarEl) {
                currentAvatarEl.style.overflow = 'hidden';
                if (currentAuthor.avatarUrl) {
                    currentAvatarEl.innerHTML = `<img src="${escapeHtml(currentAuthor.avatarUrl)}" alt="${escapeHtml(currentAuthor.name)}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block;" />`;
                } else {
                    currentAvatarEl.textContent = currentAuthor.initial || 'U';
                }
            }

            const postId = post.dataset.postId;
            if (postId && UUID_REGEX.test(postId)) {
                try {
                    const res = await fetch(`/api/posts/${postId}/comments`, { credentials: 'include' });
                    if (res.ok) {
                        const json = await res.json();
                        if (json.success && Array.isArray(json.data)) {
                            const mapped = [];
                            const byId = new Map();
                            json.data.forEach(row => {
                                const authorName = row.author?.display_name || row.author?.username || 'User';
                                const item = {
                                    id: row.id,
                                    authorId: row.author_id || row.author?.id || '',
                                    avatarUrl: row.author?.avatar_url || '',
                                    author: authorName,
                                    initial: String(authorName).replace(/^(?:♾️|♾|∞|@)+/u, '').trim().charAt(0).toUpperCase() || 'U',
                                    text: row.content,
                                    time: new Date(row.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                                    likes: row.like_count || 0,
                                    liked: false,
                                    replies: [],
                                    shares: 0,
                                    reposts: 0,
                                    reposted: false,
                                    bookmarked: false
                                };
                                byId.set(row.id, item);
                                if (!row.parent_comment_id) mapped.push(item);
                            });
                            json.data.forEach(row => {
                                if (row.parent_comment_id && byId.has(row.parent_comment_id) && byId.has(row.id)) {
                                    byId.get(row.parent_comment_id).replies.push(byId.get(row.id));
                                }
                            });
                            postCommentsByKey.set(getPostKey(post), mapped);
                        }
                    }
                } catch {}
            }

            const totalLoadedComments = countCommentsRecursive(getPostComments(post));
            syncPostCommentCount(post, totalLoadedComments);
            renderPostComments();

            const overlay = document.getElementById('postCommentsOverlay');
            overlay.style.display = 'block';
            overlay.scrollTop = 0;
            document.getElementById('postCommentsInput').value = '';
            if (postId && UUID_REGEX.test(postId)) {
                window.__activeCommentPostId = postId;
                overlay.dataset.activePostId = postId;
                const _ownerUser = typeof window.getPostAuthorCleanUsername === 'function' ? window.getPostAuthorCleanUsername(post) : '';
                window.__activeCommentPostUsername = _ownerUser || '';
                overlay.dataset.activePostUsername = _ownerUser || '';
                if (typeof window.setInfinityPostUrl === 'function') {
                    window.setInfinityPostUrl(postId, post);
                }
            }
        }

        function closePostComments() {
            const overlay = document.getElementById('postCommentsOverlay');
            if (overlay) {
                overlay.style.display = 'none';
                delete overlay.dataset.activePostId;
                delete overlay.dataset.activePostUsername;
            }
            window.__activeCommentPostId = '';
            window.__activeCommentPostUsername = '';
            activeCommentPost = null;
            activeCommentButton = null;
            if (typeof window.resetInfinityUrlToHome === 'function') {
                window.resetInfinityUrlToHome(false);
            }
        }

        function togglePostCommentSort() {
            postCommentSort = postCommentSort === 'recent' ? 'top' : 'recent';
            document.getElementById('postCommentsSortLabel').textContent = postCommentSort === 'recent' ? 'Recent' : 'Top';
            renderPostComments();
        }

        function buildCommentElement(comment, depth = 0, hasNextSibling = false, parentAuthor = '') {
            const thread = document.createElement('div');
            thread.className = 'post-comment-thread';

            const row = document.createElement('article');
            row.className = 'post-comment';
            row.dataset.commentId = String(comment.id);
            if (comment.authorId) row.dataset.authorId = String(comment.authorId);
            if (comment.author) row.dataset.postAuthor = String(comment.author);
            if (comment.text) row.dataset.postCaption = String(comment.text);

            const repliesArr = Array.isArray(comment.replies) ? comment.replies : [];

            const rail = document.createElement('div');
            rail.className = 'post-comment-rail';
            if (depth > 0) {
                const topLine = document.createElement('div');
                topLine.className = 'post-comment-top-line';
                rail.appendChild(topLine);
            }

            const avatar = document.createElement('div');
            avatar.className = 'post-comments-avatar';
            avatar.style.overflow = 'hidden';
            if (comment.avatarUrl) {
                avatar.innerHTML = `<img src="${escapeHtml(comment.avatarUrl)}" alt="${escapeHtml(comment.author || 'User')}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block;" />`;
            } else {
                avatar.textContent = comment.initial || String(comment.author || 'V').replace(/^(?:♾️|♾|∞|@)+/u, '').trim().charAt(0).toUpperCase() || 'V';
            }
            rail.appendChild(avatar);

            if (repliesArr.length > 0 || hasNextSibling) {
                const connector = document.createElement('div');
                connector.className = 'post-comment-connector';
                rail.appendChild(connector);
            }

            const body = document.createElement('div');
            body.className = 'post-comment-body';
            if (depth > 0) body.style.paddingTop = '12px';
            const meta = document.createElement('div');
            meta.className = 'post-comment-meta';
            meta.textContent = parentAuthor
                ? `${comment.author} · ${comment.time || ''} · ↳ ${parentAuthor}`
                : `${comment.author} · ${comment.time || ''}`;
            const text = document.createElement('div');
            text.textContent = comment.text;

            const actions = document.createElement('div');
            actions.className = 'post-actions';

            const leftGroup = document.createElement('div');
            leftGroup.className = 'action-group-left';

            const likeButton = document.createElement('button');
            likeButton.type = 'button';
            likeButton.className = 'action-btn' + (comment.liked ? ' liked' : '');
            likeButton.setAttribute('aria-label', 'Like comment');
            likeButton.innerHTML = `<i class="${comment.liked ? 'fa-solid fa-heart' : 'fa-regular fa-heart'}"></i><span class="action-count">${comment.likes || 0}</span>`;
            likeButton.addEventListener('click', () => toggleCommentLike(comment.id));

            const replyButton = document.createElement('button');
            replyButton.type = 'button';
            replyButton.className = 'action-btn';
            replyButton.setAttribute('aria-label', 'Reply to comment');
            replyButton.innerHTML = `<i class="fa-regular fa-comment"></i><span class="action-count">${repliesArr.length}</span>`;
            replyButton.addEventListener('click', () => showCommentReplyForm(comment.id));

            const repostButton = document.createElement('button');
            repostButton.type = 'button';
            repostButton.className = 'action-btn' + (comment.reposted ? ' reposted' : '');
            repostButton.setAttribute('aria-label', 'Repost comment');
            repostButton.innerHTML = `<i class="fa-solid fa-retweet"></i><span class="action-count">${comment.reposts || 0}</span>`;
            repostButton.addEventListener('click', () => toggleCommentRepost(comment.id));

            leftGroup.append(likeButton, replyButton, repostButton);

            const rightGroup = document.createElement('div');
            rightGroup.className = 'action-group-right';

            const phoneButton = document.createElement('button');
            phoneButton.type = 'button';
            phoneButton.className = 'action-btn';
            phoneButton.title = 'Phone';
            phoneButton.innerHTML = '<i class="fa-solid fa-phone"></i>';
            phoneButton.addEventListener('click', () => handlePostContactAction('phone', phoneButton));

            const emailButton = document.createElement('button');
            emailButton.type = 'button';
            emailButton.className = 'action-btn';
            emailButton.title = 'Mail';
            emailButton.innerHTML = '<i class="fa-solid fa-envelope"></i>';
            emailButton.addEventListener('click', () => handlePostContactAction('email', emailButton));

            const locationButton = document.createElement('button');
            locationButton.type = 'button';
            locationButton.className = 'action-btn';
            locationButton.title = 'Location';
            locationButton.innerHTML = '<i class="fa-solid fa-location-dot"></i>';
            locationButton.addEventListener('click', () => handlePostContactAction('location', locationButton));

            const whatsappButton = document.createElement('button');
            whatsappButton.type = 'button';
            whatsappButton.className = 'action-btn';
            whatsappButton.title = 'WhatsApp';
            whatsappButton.innerHTML = '<i class="fa-brands fa-whatsapp"></i>';
            whatsappButton.addEventListener('click', () => handlePostContactAction('whatsapp', whatsappButton));

            const shareButton = document.createElement('button');
            shareButton.type = 'button';
            shareButton.className = 'action-btn';
            shareButton.title = 'Share';
            shareButton.innerHTML = '<i class="fa-regular fa-paper-plane"></i>';
            shareButton.addEventListener('click', () => shareComment(comment.id, shareButton));

            const downloadButton = document.createElement('button');
            downloadButton.type = 'button';
            downloadButton.className = 'action-btn';
            downloadButton.title = 'Download';
            downloadButton.innerHTML = '<i class="fa-solid fa-download"></i>';
            downloadButton.addEventListener('click', () => {
                const blob = new Blob([`${comment.author}: ${comment.text}`], { type: 'text/plain' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = 'comment.txt';
                a.click();
                URL.revokeObjectURL(a.href);
            });

            rightGroup.append(phoneButton, emailButton, locationButton, whatsappButton, shareButton, downloadButton);
            actions.append(leftGroup, rightGroup);

            body.append(meta, text, actions);

            row.append(rail, body);
            thread.appendChild(row);

            if (repliesArr.length > 0) {
                const repliesWrap = document.createElement('div');
                repliesWrap.className = 'post-comment-replies';
                repliesArr.forEach((reply, idx) => {
                    if (!reply.id) reply.id = 'reply_' + Math.random().toString(36).slice(2, 9);
                    if (!Array.isArray(reply.replies)) reply.replies = [];
                    const replyHasSibling = idx < repliesArr.length - 1 || hasNextSibling;
                    repliesWrap.appendChild(buildCommentElement(reply, depth + 1, replyHasSibling, comment.author || ''));
                });
                thread.appendChild(repliesWrap);
            }

            return thread;
        }

        function renderPostComments() {
            const list = document.getElementById('postCommentsList');
            list.replaceChildren();
            if (!activeCommentPost) return;

            const comments = getPostComments(activeCommentPost);
            const orderedComments = postCommentSort === 'recent' ? [...comments].reverse() : [...comments];
            if (!orderedComments.length) {
                const emptyMessage = document.createElement('div');
                emptyMessage.className = 'post-comments-empty';
                emptyMessage.textContent = 'Be the first to comment.';
                list.appendChild(emptyMessage);
                return;
            }

            orderedComments.forEach(comment => {
                list.appendChild(buildCommentElement(comment, 0));
            });
        }

        function createCommentAction(iconClass, count, label) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'post-comment-action';
            button.setAttribute('aria-label', label);

            const icon = document.createElement('i');
            icon.className = iconClass;
            button.appendChild(icon);
            if (count !== null) {
                const countLabel = document.createElement('span');
                countLabel.className = 'action-count';
                countLabel.textContent = String(count);
                button.appendChild(countLabel);
            }
            return button;
        }

        function findCommentRecursive(list, commentId) {
            for (const c of list) {
                if (String(c.id) === String(commentId)) return c;
                if (Array.isArray(c.replies) && c.replies.length > 0) {
                    const found = findCommentRecursive(c.replies, commentId);
                    if (found) return found;
                }
            }
            return null;
        }

        function findPostComment(commentId) {
            return findCommentRecursive(getPostComments(activeCommentPost), commentId);
        }

        function toggleCommentLike(commentId) {
            const comment = findPostComment(commentId);
            if (!comment) return;

            comment.liked = !comment.liked;
            comment.likes = Math.max(0, (comment.likes || 0) + (comment.liked ? 1 : -1));
            persistPostComments(activeCommentPost);
            renderPostComments();
        }

        function toggleCommentRepost(commentId) {
            const comment = findPostComment(commentId);
            if (!comment) return;

            comment.reposted = !comment.reposted;
            comment.reposts = Math.max(0, (comment.reposts || 0) + (comment.reposted ? 1 : -1));
            persistPostComments(activeCommentPost);
            renderPostComments();
        }

        function toggleCommentBookmark(commentId) {
            const comment = findPostComment(commentId);
            if (!comment) return;

            comment.bookmarked = !comment.bookmarked;
            persistPostComments(activeCommentPost);
            renderPostComments();
        }

        function shareComment(commentId, buttonEl = null) {
            const comment = findPostComment(commentId);
            if (!comment) return;

            comment.shares = (comment.shares || 0) + 1;
            persistPostComments(activeCommentPost);
            renderPostComments();
            openShareModal(buttonEl);
        }

        function updateCommentRowDomId(oldId, newId) {
            const listEl = document.getElementById('postCommentsList');
            if (!listEl) return;
            const row = Array.from(listEl.querySelectorAll('.post-comment')).find(el => el.dataset.commentId === String(oldId));
            if (row) row.dataset.commentId = String(newId);
        }

        function showCommentReplyForm(commentId) {
            const listEl = document.getElementById('postCommentsList');
            const row = listEl
                ? Array.from(listEl.querySelectorAll('.post-comment')).find(el => el.dataset.commentId === String(commentId))
                : null;
            if (!row) return;
            const bodyEl = row.querySelector(':scope > .post-comment-body');
            if (!bodyEl) return;
            const existingForm = bodyEl.querySelector(':scope > .post-comment-reply-form');
            if (existingForm) {
                existingForm.querySelector('.post-comment-reply-input')?.focus();
                return;
            }

            const form = document.createElement('form');
            form.className = 'post-comment-reply-form';
            const input = document.createElement('input');
            input.className = 'post-comment-reply-input';
            input.type = 'text';
            input.placeholder = 'Add a reply...';
            input.autocomplete = 'off';
            input.setAttribute('aria-label', 'Add a reply');
            const submit = document.createElement('button');
            submit.className = 'post-comment-reply-submit';
            submit.type = 'submit';
            submit.textContent = 'Reply';

            form.addEventListener('submit', async event => {
                event.preventDefault();
                event.stopPropagation();
                const text = input.value.trim();
                const targetPost = activeCommentPost;
                const currentRowId = row.dataset.commentId || commentId;
                const comment = findCommentRecursive(getPostComments(targetPost), currentRowId) || findCommentRecursive(getPostComments(targetPost), commentId);
                if (!text || !comment || !targetPost) return;
                const { id: authorId, name, initial, avatarUrl } = getCurrentAuthorInfo();
                if (!Array.isArray(comment.replies)) comment.replies = [];
                const tempReplyId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
                const newReply = {
                    id: tempReplyId,
                    authorId,
                    avatarUrl,
                    author: name,
                    initial,
                    text,
                    time: 'now',
                    likes: 0,
                    liked: false,
                    replies: [],
                    shares: 0,
                    reposts: 0,
                    reposted: false,
                    bookmarked: false
                };
                comment.replies.push(newReply);
                syncPostCommentCount(targetPost, countCommentsRecursive(getPostComments(targetPost)));
                persistPostComments(targetPost);
                renderPostComments();

                const postId = targetPost.dataset?.postId;
                if (postId && UUID_REGEX.test(postId)) {
                    newReply._savePromise = (async () => {
                        try {
                            if (comment._savePromise) {
                                await comment._savePromise;
                            }
                            const resolvedParentId = String(comment.id || '');
                            if (!UUID_REGEX.test(resolvedParentId)) return;
                            const res = await fetch(`/api/posts/${postId}/comments`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                credentials: 'include',
                                body: JSON.stringify({ content: text, parent_comment_id: resolvedParentId })
                            });
                            if (res.ok) {
                                const json = await res.json();
                                if (json.success && json.data?.id) {
                                    const oldId = newReply.id;
                                    newReply.id = json.data.id;
                                    updateCommentRowDomId(oldId, newReply.id);
                                    persistPostComments(targetPost);
                                }
                            }
                        } catch {}
                    })();
                }
            });

            form.append(input, submit);
            const repliesWrap = bodyEl.querySelector(':scope > .post-comment-replies');
            if (repliesWrap) {
                bodyEl.insertBefore(form, repliesWrap);
            } else {
                bodyEl.appendChild(form);
            }
            input.focus();
        }

        async function submitPostComment(event) {
            event.preventDefault();
            const input = document.getElementById('postCommentsInput');
            const text = input.value.trim();
            if (!text || !activeCommentPost) return;

            const targetPost = activeCommentPost;
            const { id: authorId, name, initial, avatarUrl } = getCurrentAuthorInfo();
            const comments = getPostComments(targetPost);
            const newComment = {
                id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
                authorId,
                avatarUrl,
                author: name,
                initial,
                text,
                time: 'now',
                likes: 0,
                liked: false,
                replies: [],
                shares: 0,
                reposts: 0,
                reposted: false,
                bookmarked: false
            };
            comments.push(newComment);

            syncPostCommentCount(targetPost, countCommentsRecursive(comments));

            persistPostComments(targetPost);
            input.value = '';
            renderPostComments();

            const postId = targetPost.dataset.postId;
            if (postId && UUID_REGEX.test(postId)) {
                newComment._savePromise = (async () => {
                    try {
                        const res = await fetch(`/api/posts/${postId}/comments`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            credentials: 'include',
                            body: JSON.stringify({ content: text })
                        });
                        if (res.ok) {
                            const json = await res.json();
                            if (json.success && json.data?.id) {
                                const oldId = newComment.id;
                                newComment.id = json.data.id;
                                updateCommentRowDomId(oldId, newComment.id);
                                persistPostComments(targetPost);
                            }
                        }
                    } catch {}
                })();
            }
        }

        document.addEventListener('click', event => {
            const target = event.target instanceof Element ? event.target : null;
            const button = target?.closest('button.action-btn');
            if (!button?.querySelector('i.fa-comment') || button.closest('#postCommentsPreview') || button.closest('#postCommentsList')) return;

            const post = button.closest('.social-post-card');
            if (!post) return;

            event.preventDefault();
            event.stopImmediatePropagation();
            openPostComments(post, button);
        }, true);

        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && document.getElementById('postCommentsOverlay').style.display !== 'none') {
                closePostComments();
            }
        });

        function applyLikeStateToMatchingCards(postId, liked, likeCountNum) {
            const formatted = formatCommentCount(Math.max(0, Number(likeCountNum) || 0));
            document.querySelectorAll(`.social-post-card[data-post-id="${postId}"]`).forEach(card => {
                const likeBtn = Array.from(card.querySelectorAll('.action-btn')).find(b => b.querySelector('i.fa-heart'));
                if (!likeBtn) return;
                likeBtn.classList.toggle('liked', Boolean(liked));
                const icon = likeBtn.querySelector('i');
                if (icon) icon.className = liked ? 'fa-solid fa-heart' : 'fa-regular fa-heart';
                const countEl = likeBtn.querySelector('.action-count');
                if (countEl) countEl.textContent = formatted;
            });
        }

        function toggleLike(btn) {
            if (!requireRegistrationForPostAction()) return;
            const icon = btn.querySelector('i');
            const count = btn.querySelector('.action-count');
            if (!count) return;
            const post = btn.closest('.social-post-card');
            const wasLiked = btn.classList.contains('liked');
            const nextLiked = !wasLiked;
            const current = parseActionCount(count.textContent);
            const nextCount = Math.max(0, current + (nextLiked ? 1 : -1));

            btn.classList.toggle('liked', nextLiked);
            if (icon) icon.className = nextLiked ? 'fa-solid fa-heart' : 'fa-regular fa-heart';
            count.textContent = formatCommentCount(nextCount);

            if (post) {
                const postId = post.dataset.postId;
                if (postId && UUID_REGEX.test(postId)) {
                    applyLikeStateToMatchingCards(postId, nextLiked, nextCount);
                    fetch(`/api/posts/${postId}/like`, {
                        method: nextLiked ? 'POST' : 'DELETE',
                        credentials: 'include'
                    })
                        .then(async res => {
                            const json = await res.json().catch(() => null);
                            if (!res.ok || !json?.success) {
                                applyLikeStateToMatchingCards(postId, wasLiked, current);
                                return;
                            }
                            if (json.data && typeof json.data.like_count === 'number') {
                                applyLikeStateToMatchingCards(postId, Boolean(json.data.liked), json.data.like_count);
                            }
                        })
                        .catch(() => {
                            applyLikeStateToMatchingCards(postId, wasLiked, current);
                        });
                } else {
                    const key = getPostKey(post);
                    const store = loadSocialStore();
                    store.posts[key] = store.posts[key] || {};
                    store.posts[key].liked = nextLiked;
                    store.posts[key].likeCount = count.textContent;
                    saveSocialStore(store);
                }
            }
        }


        window.downloadPostMedia = function (btn) {
            if (typeof requireRegistrationForPostAction === 'function' && !requireRegistrationForPostAction()) return;
            const post = btn?.closest('.social-post-card');
            if (!post) return;
            const img = post.querySelector('.post-media-container img');
            const vid = post.querySelector('.post-media-container video');
            const aud = post.querySelector('.post-media-container audio');
            const fileLink = post.querySelector('.post-media-container a[href]');
            const mediaSrc = img?.src || vid?.src || aud?.src || fileLink?.href || '';

            if (mediaSrc) {
                const a = document.createElement('a');
                a.href = mediaSrc;
                a.download = fileLink?.getAttribute('download') || 'infinity-media';
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
                document.body.appendChild(a);
                a.click();
                a.remove();
                return;
            }

            const text = (post.querySelector('.post-text')?.textContent || '').trim();
            const author = (post.querySelector('.post-author-info h4')?.textContent || 'post').trim();
            const blob = new Blob([author + '\n\n' + text], { type: 'text/plain' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'infinity-post.txt';
            a.click();
            URL.revokeObjectURL(a.href);
        };

        function toggleBookmark(btn) {
            if (!requireRegistrationForPostAction()) return;
            const post = btn.closest('.social-post-card');
            const nextBookmarked = !btn.classList.contains('bookmarked');
            btn.classList.toggle('bookmarked', nextBookmarked);
            const icon = btn.querySelector('i');
            if (icon) icon.className = nextBookmarked ? 'fa-solid fa-bookmark' : 'fa-regular fa-bookmark';

            if (post) {
                const key = getPostKey(post);
                const store = loadSocialStore();
                store.posts[key] = store.posts[key] || {};
                store.posts[key].bookmarked = nextBookmarked;
                saveSocialStore(store);

                const postId = post.dataset.postId;
                if (postId && UUID_REGEX.test(postId)) {
                    fetch(`/api/posts/${postId}/bookmark`, {
                        method: nextBookmarked ? 'POST' : 'DELETE',
                        credentials: 'include'
                    }).catch(() => {});
                }
            }
        }

        function getCurrentUserRepostIdentity() {
            let profile = null;
            try {
                const ud = JSON.parse(localStorage.getItem('userData') || 'null');
                profile = ud?.profile || null;
            } catch {}
            const activeIdentity = typeof getActiveAccountIdentity === 'function' ? getActiveAccountIdentity() : null;
            const uid = activeIdentity?.id || profile?.id || (typeof getCurrentViewerUserId === 'function' ? getCurrentViewerUserId() : '') || '';
            const rawName = profile?.display_name || profile?.username || activeIdentity?.username || 'You';
            const displayName = String(rawName).trim() || 'You';
            let avatarUrl = String(profile?.avatar_url || '').trim();
            if (!avatarUrl) {
                const domAvatar = document.querySelector('#userFeedSection [data-feed-avatar-img], #personalProfilePage [data-feed-avatar-img], [data-feed-avatar-img]');
                if (domAvatar && domAvatar.getAttribute('src')) {
                    avatarUrl = domAvatar.getAttribute('src');
                }
            }
            const initial = displayName.replace(/^(?:♾️|♾|∞|@)+/u, '').trim().charAt(0).toUpperCase() || 'U';
            return { id: String(uid), displayName, avatarUrl, initial };
        }

        function buildRepostCardFromSource(sourcePost, origPostId, originKey) {
            const me = getCurrentUserRepostIdentity();
            const originBlock = sourcePost.querySelector('.repost-origin-block');
            const origHeader = originBlock ? originBlock.querySelector('.repost-origin-header') : sourcePost.querySelector('.post-header');
            const origAvatarEl = origHeader?.querySelector('.post-avatar');
            const origAvatarHtml = origAvatarEl ? origAvatarEl.innerHTML : 'U';
            const origAuthorName = (origHeader?.querySelector('.post-author-info h4')?.textContent || 'User').trim();
            const origDateLabel = (origHeader?.querySelector('.post-author-info span')?.textContent || '').trim();
            const origAuthorId = String(origHeader?.dataset?.authorId || sourcePost.dataset.authorId || '').trim();
            const origFollowBtn = origHeader?.querySelector('.follow-btn');
            const origIsFollowing = Boolean(origFollowBtn?.classList.contains('following'));

            const origTextEl = originBlock ? originBlock.querySelector('.repost-origin-content .post-text') : sourcePost.querySelector(':scope > .post-text');
            const origMediaEl = originBlock ? originBlock.querySelector('.repost-origin-content .post-media-container') : sourcePost.querySelector(':scope > .post-media-container');
            const origTextHtml = origTextEl ? origTextEl.outerHTML : '';
            const origMediaHtml = origMediaEl ? origMediaEl.outerHTML : '';

            const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
            const card = document.createElement('div');
            card.className = 'social-post-card';
            card.dataset.type = sourcePost.dataset.type || 'text';
            card.dataset.types = sourcePost.dataset.types || sourcePost.dataset.type || 'text';
            card.dataset.createdAt = new Date().toISOString();
            card.dataset.repostedOriginKey = originKey;
            if (origPostId) card.dataset.repostedPostId = String(origPostId);
            if (me.id) card.dataset.authorId = me.id;

            const myAvatarHtml = me.avatarUrl
                ? `<img src="${esc(me.avatarUrl)}" alt="${esc(me.displayName)}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block;" />`
                : esc(me.initial);

            card.innerHTML = `
                <div class="post-header">
                    <div class="post-avatar" style="overflow:hidden;">${myAvatarHtml}</div>
                    <div class="post-author-info">
                        <h4>${esc(me.displayName)}</h4>
                        <div class="post-meta-line">
                            <span class="post-avatar-handle">@AVATAR</span>
                            <button type="button" class="post-username-info-btn" data-username="${esc(me.username || me.displayName)}" onclick="togglePostUsernameInfo(this, event)" title="View username" aria-label="View username"><i class="fa-solid fa-circle-info"></i></button>
                            <span class="post-username-reveal" style="display:none;"></span>
                            <span class="post-date-label">${esc(formatPostDateOnly())}</span>
                        </div>
                    </div>
                    <button type="button" class="follow-btn" data-author="${esc(me.displayName)}"${me.id ? ` data-author-id="${esc(me.id)}"` : ''} onclick="toggleFollow(this)">+ SUPPORT</button>
                </div>
                <div class="repost-origin-block">
                    <div class="repost-connector-row">
                        <svg class="repost-connector-arrow" viewBox="0 0 24 60" fill="none" aria-hidden="true">
                            <path d="M 3 0 L 3 44 Q 3 48 7 48 L 21 48" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                            <path d="M 17 44 L 22 48 L 17 52" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                        </svg>
                        <span class="repost-label">Reposted</span>
                    </div>
                    <div class="post-header repost-origin-header"${origAuthorId ? ` data-author-id="${esc(origAuthorId)}"` : ''}>
                        <div class="post-avatar" style="overflow:hidden;">${origAvatarHtml}</div>
                        <div class="post-author-info">
                            <h4>${esc(origAuthorName)}</h4>
                            <span>${esc(origDateLabel)}</span>
                        </div>
                        <button type="button" class="follow-btn${origIsFollowing ? ' following' : ''}" data-author="${esc(origAuthorName)}"${origAuthorId ? ` data-author-id="${esc(origAuthorId)}"` : ''} onclick="toggleFollow(this)">${origIsFollowing ? 'Supporting...' : '+ SUPPORT'}</button>
                    </div>
                    <div class="repost-origin-content">
                        ${origTextHtml}
                        ${origMediaHtml}
                    </div>
                </div>
                <div class="post-actions">
                    <div class="action-group-left">
                        <button class="action-btn" onclick="toggleLike(this)"><i class="fa-regular fa-heart"></i><span class="action-count">0</span></button>
                        <button class="action-btn" onclick="openPostComments(this.closest('.social-post-card'), this)"><i class="fa-regular fa-comment"></i><span class="action-count">0</span></button>
                        <button class="action-btn" onclick="toggleRepost(this)"><i class="fa-solid fa-retweet"></i><span class="action-count">0</span></button>
                    </div>
                    <div class="action-group-right">
                        <button class="action-btn" onclick="handlePostContactAction('phone', this)" title="Phone"><i class="fa-solid fa-phone"></i></button>
                        <button class="action-btn" onclick="handlePostContactAction('email', this)" title="Mail"><i class="fa-solid fa-envelope"></i></button>
                        <button class="action-btn" onclick="handlePostContactAction('location', this)" title="Location"><i class="fa-solid fa-location-dot"></i></button>
                        <button class="action-btn" onclick="handlePostContactAction('whatsapp', this)" title="WhatsApp"><i class="fa-brands fa-whatsapp"></i></button>
                        <button class="action-btn" onclick="openShareModal(this)" title="Share"><i class="fa-regular fa-paper-plane"></i></button>
                        <button class="action-btn" onclick="downloadPostMedia(this)" title="Download"><i class="fa-solid fa-download"></i></button>
                    </div>
                </div>
            `;
            return card;
        }

        function toggleRepost(btn) {
            if (!requireRegistrationForPostAction()) return;
            const count = btn.querySelector('.action-count');
            if (!count) return;
            const post = btn.closest('.social-post-card');
            const nextReposted = !btn.classList.contains('reposted');
            btn.classList.toggle('reposted', nextReposted);
            const current = parseActionCount(count.textContent);
            const nextCount = Math.max(0, current + (nextReposted ? 1 : -1));
            count.textContent = formatCommentCount(nextCount);

            if (post) {
                const key = getPostKey(post);
                const store = loadSocialStore();
                store.posts[key] = store.posts[key] || {};
                store.posts[key].reposted = nextReposted;
                store.posts[key].repostCount = count.textContent;
                saveSocialStore(store);

                const origPostId = String(post.dataset.repostedPostId || post.dataset.postId || '').trim();
                const originKey = origPostId || key;
                const me = getCurrentUserRepostIdentity();

                if (nextReposted) {
                    const insertedCards = [];
                    ['userFeed', 'visitorFeed', 'socialFeed'].forEach((feedId) => {
                        const feedEl = document.getElementById(feedId);
                        if (!feedEl) return;
                        const already = Array.from(feedEl.querySelectorAll('.social-post-card')).find((c) => {
                            const cOrig = String(c.dataset.repostedPostId || '').trim();
                            const cKey = String(c.dataset.repostedOriginKey || '').trim();
                            const cAuthor = String(c.dataset.authorId || '').trim();
                            return (cKey && cKey === originKey) || (origPostId && cOrig === origPostId && (!me.id || !cAuthor || cAuthor === me.id));
                        });
                        if (already) return;
                        const newCard = buildRepostCardFromSource(post, origPostId, originKey);
                        newCard.style.display = 'flex';
                        feedEl.prepend(newCard);
                        insertedCards.push(newCard);
                    });

                    if (origPostId && UUID_REGEX.test(origPostId)) {
                        const rawTypes = String(post.dataset.types || post.dataset.type || 'text')
                            .split(',').map(t => t.trim().toLowerCase()).filter(Boolean);
                        const validTypes = ['text', 'image', 'video', 'audio', 'file', 'service', 'product', 'vacancy', 'job', 'poll'];
                        const primaryType = rawTypes.find(t => validTypes.includes(t)) || 'text';
                        const typesList = rawTypes.length ? rawTypes : [primaryType];

                        fetch(`/api/posts/${origPostId}/share`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            credentials: 'include',
                            body: JSON.stringify({ share_type: 'repost' })
                        })
                        .then(res => res.ok ? res.json().catch(() => null) : null)
                        .then(json => {
                            if (typeof json?.repost_count === 'number') {
                                const formatted = formatCommentCount(json.repost_count);
                                document.querySelectorAll(`.social-post-card[data-post-id="${origPostId}"]`).forEach(c => {
                                    const rb = Array.from(c.querySelectorAll('.action-btn')).find(b => b.querySelector('i.fa-retweet'));
                                    const rc = rb?.querySelector('.action-count');
                                    if (rc) rc.textContent = formatted;
                                    if (rb) rb.classList.add('reposted');
                                });
                                const s = loadSocialStore();
                                s.posts[key] = s.posts[key] || {};
                                s.posts[key].reposted = true;
                                s.posts[key].repostCount = formatted;
                                saveSocialStore(s);
                            }
                        })
                        .catch(() => {});

                        fetch('/api/posts', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            credentials: 'include',
                            body: JSON.stringify({
                                type: primaryType,
                                types: typesList,
                                content: '',
                                media_url: null,
                                visibility: 'public',
                                reposted_post_id: origPostId
                            })
                        })
                        .then(res => {
                            if (res.status === 401) {
                                window.location.href = '/login?type=personal&register=true';
                                return null;
                            }
                            return res.ok ? res.json().catch(() => null) : null;
                        })
                        .then(json => {
                            const createdId = json?.data?.id;
                            if (!createdId) return;
                            insertedCards.forEach(c => {
                                c.dataset.postId = String(createdId);
                                c.dataset.dbSynced = 'true';
                            });
                        })
                        .catch(() => {});
                    }
                } else {
                    ['userFeed', 'visitorFeed', 'socialFeed'].forEach((feedId) => {
                        const feedEl = document.getElementById(feedId);
                        if (!feedEl) return;
                        feedEl.querySelectorAll('.social-post-card').forEach((c) => {
                            const cOrig = String(c.dataset.repostedPostId || '').trim();
                            const cKey = String(c.dataset.repostedOriginKey || '').trim();
                            const cAuthor = String(c.dataset.authorId || '').trim();
                            if ((cKey && cKey === originKey) || (origPostId && cOrig === origPostId && (!me.id || !cAuthor || cAuthor === me.id))) {
                                c.remove();
                            }
                        });
                    });
                    if (origPostId && UUID_REGEX.test(origPostId)) {
                        fetch(`/api/posts/${origPostId}/share`, {
                            method: 'DELETE',
                            credentials: 'include'
                        })
                        .then(res => res.ok ? res.json().catch(() => null) : null)
                        .then(json => {
                            if (typeof json?.repost_count === 'number') {
                                const formatted = formatCommentCount(json.repost_count);
                                document.querySelectorAll(`.social-post-card[data-post-id="${origPostId}"]`).forEach(c => {
                                    const rb = Array.from(c.querySelectorAll('.action-btn')).find(b => b.querySelector('i.fa-retweet'));
                                    const rc = rb?.querySelector('.action-count');
                                    if (rc) rc.textContent = formatted;
                                    if (rb) rb.classList.remove('reposted');
                                });
                                const s = loadSocialStore();
                                s.posts[key] = s.posts[key] || {};
                                s.posts[key].reposted = false;
                                s.posts[key].repostCount = formatted;
                                saveSocialStore(s);
                            }
                        })
                        .catch(() => {});
                    }
                }
            }
        }

        function getFollowButtonTargetKey(btn) {
            const header = btn?.closest('.post-header');
            const post = btn?.closest('.social-post-card');
            const author = (header?.querySelector('.post-author-info h4')?.textContent || post?.querySelector('.post-author-info h4')?.textContent || btn?.dataset?.author || '').trim();
            return author.toLowerCase();
        }

        function applySupportStateToAllButtons(targetKey, isSupported) {
            if (!targetKey) return;
            document.querySelectorAll('.follow-btn').forEach(b => {
                if (getFollowButtonTargetKey(b) === targetKey) {
                    b.classList.toggle('following', isSupported);
                    b.textContent = isSupported ? 'Supporting...' : '+ SUPPORT';
                }
            });
        }

        async function syncTargetSupportsFromDatabase() {
            try {
                const activeUid = (typeof getActiveAccountIdentity === 'function' ? getActiveAccountIdentity()?.id : null) || (typeof getCurrentViewerUserId === 'function' ? getCurrentViewerUserId() : null);
                const url = '/api/support' + (activeUid ? ('?viewer_id=' + encodeURIComponent(activeUid)) : '');
                const res = await fetch(url, { credentials: 'include', cache: 'no-store' });
                if (!res.ok) return;
                const json = await res.json();
                if (!json || !json.success || !json.data || !Array.isArray(json.data.supported_targets)) return;
                const supportedSet = new Set(json.data.supported_targets.map(t => String(t).toLowerCase()));
                const store = loadSocialStore();
                store.followsByAccount = store.followsByAccount || {};
                const acctKey = activeUid || 'anon';
                store.followsByAccount[acctKey] = {};
                document.querySelectorAll('.follow-btn').forEach(b => {
                    const key = getFollowButtonTargetKey(b);
                    if (!key) return;
                    const isSupported = supportedSet.has(key);
                    store.followsByAccount[acctKey][key] = isSupported;
                    b.classList.toggle('following', isSupported);
                    b.textContent = isSupported ? 'Supporting...' : '+ SUPPORT';
                });
                saveSocialStore(store);
            } catch {}
        }

        window.syncTargetSupportsFromDatabase = syncTargetSupportsFromDatabase;
        window.toggleFollow = toggleFollow;
        window.syncSupportButtonElement = function (btn) {
            if (!btn) return;
            const key = getFollowButtonTargetKey(btn);
            if (!key) return;
            try {
                const activeUid = (typeof getActiveAccountIdentity === 'function' ? getActiveAccountIdentity()?.id : null) || (typeof getCurrentViewerUserId === 'function' ? getCurrentViewerUserId() : null);
                const acctKey = activeUid || 'anon';
                const store = loadSocialStore();
                const isSupported = Boolean(store?.followsByAccount?.[acctKey]?.[key]);
                btn.classList.toggle('following', isSupported);
                btn.textContent = isSupported ? 'Supporting...' : '+ SUPPORT';
            } catch {}
        };

        async function toggleFollow(btn) {
            const post = btn?.closest('.social-post-card');
            const header = btn?.closest('.post-header');
            const isNestedOrigin = Boolean(header?.classList.contains('repost-origin-header'));
            const activeIdentity = typeof getActiveAccountIdentity === 'function' ? getActiveAccountIdentity() : null;
            const activeUid = activeIdentity?.id || (typeof getCurrentViewerUserId === 'function' ? getCurrentViewerUserId() : null);
            const postAuthorId = String(btn?.dataset?.authorId || header?.dataset?.authorId || (!isNestedOrigin ? (post?.dataset?.authorId || post?.dataset?.userId) : '') || '').trim();
            const activeName = String(activeIdentity?.display_name || activeIdentity?.username || '').trim().toLowerCase();
            const postAuthorName = (header?.querySelector('.post-author-info h4')?.textContent || post?.querySelector('.post-author-info h4')?.textContent || btn?.dataset?.author || '').trim().toLowerCase();
            const isOwnPost = Boolean(
                (activeUid && postAuthorId && activeUid === postAuthorId) ||
                (!isNestedOrigin && post && (post.closest('#userFeed') || post.closest('#workerUserFeed'))) ||
                (activeUid && activeName && postAuthorName && activeName === postAuthorName && !postAuthorId)
            );
            if (isOwnPost) {
                alert('You cannot support your own account.');
                return;
            }

            const targetKey = getFollowButtonTargetKey(btn);
            const nextSupported = !btn.classList.contains('following');
            applySupportStateToAllButtons(targetKey, nextSupported);

            if (targetKey) {
                const acctKey = activeUid || 'anon';
                const store = loadSocialStore();
                store.followsByAccount = store.followsByAccount || {};
                store.followsByAccount[acctKey] = store.followsByAccount[acctKey] || {};
                store.followsByAccount[acctKey][targetKey] = nextSupported;
                saveSocialStore(store);

                try {
                    const res = await fetch('/api/support', {
                        method: 'POST',
                        credentials: 'include',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            target_key: targetKey,
                            user_id: activeUid || undefined,
                            author_id: postAuthorId || undefined
                        })
                    });
                    if (res.status === 401) {
                        applySupportStateToAllButtons(targetKey, !nextSupported);
                        window.location.href = '/login?type=personal&register=true';
                        return;
                    }
                    const json = await res.json().catch(() => ({}));
                    if (res.ok && json?.success && json?.data) {
                        const confirmed = Boolean(json.data.supported);
                        const newCount = Number(json.data.supporters_count ?? 0);
                        applySupportStateToAllButtons(targetKey, confirmed);
                        const updatedStore = loadSocialStore();
                        updatedStore.followsByAccount = updatedStore.followsByAccount || {};
                        updatedStore.followsByAccount[acctKey] = updatedStore.followsByAccount[acctKey] || {};
                        updatedStore.followsByAccount[acctKey][targetKey] = confirmed;
                        saveSocialStore(updatedStore);
                        if (typeof getCachedNetworks === 'function' && typeof setCachedNetworks === 'function') {
                            const updatedNets = getCachedNetworks().map(item => {
                                if (!item) return item;
                                const matchOwner = postAuthorId && String(item.owner_id || '') === postAuthorId;
                                const matchName = String(item.name || '').replace(/^@+/, '').trim().toLowerCase() === targetKey;
                                return (matchOwner || matchName) ? { ...item, is_supported: confirmed, supporters_count: newCount } : item;
                            });
                            setCachedNetworks(updatedNets);
                            if (typeof renderJoinNetworkList === 'function' && document.getElementById('joinNetworkOverlay')?.style.display !== 'none') {
                                renderJoinNetworkList(updatedNets);
                            }
                        }
                    } else {
                        applySupportStateToAllButtons(targetKey, !nextSupported);
                    }
                } catch {}
            }
        }

        // ── SHARE MODAL LOGIC ──
        function recordShareInteraction(btn) {
            if (!btn) return;
            const count = btn.querySelector('.action-count');
            const post = btn.closest('.social-post-card');
            if (count) {
                const current = parseActionCount(count.textContent);
                count.textContent = formatCommentCount(current + 1);
            }
            if (post) {
                const key = getPostKey(post);
                const store = loadSocialStore();
                store.posts[key] = store.posts[key] || {};
                if (count) store.posts[key].shareCount = count.textContent;
                saveSocialStore(store);

                const postId = post.dataset.postId;
                if (postId && UUID_REGEX.test(postId)) {
                    fetch(`/api/posts/${postId}/share`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'include',
                        body: JSON.stringify({ share_type: 'external' })
                    }).catch(() => {});
                }
            }
        }

        function openShareModal(triggerBtn = null) {
            if (!requireRegistrationForPostAction()) return;
            activeShareButton = triggerBtn || (window.event?.currentTarget instanceof Element ? window.event.currentTarget : null);
            if (activeShareButton) {
                recordShareInteraction(activeShareButton);
            }
            document.getElementById('shareModalOverlay').classList.add('active');
        }

        function closeShareModal(event) {
            document.getElementById('shareModalOverlay').classList.remove('active');
        }

        function restoreAllSocialInteractions() {
            const store = loadSocialStore();
            document.querySelectorAll('.social-post-card').forEach(post => {
                const key = getPostKey(post);
                const saved = post.dataset.dbSynced === 'true' ? null : store.posts?.[key];
                if (saved) {
                    const likeBtn = Array.from(post.querySelectorAll('.action-btn')).find(b => b.querySelector('i.fa-heart'));
                    if (likeBtn && typeof saved.liked === 'boolean') {
                        likeBtn.classList.toggle('liked', saved.liked);
                        const icon = likeBtn.querySelector('i');
                        if (icon) icon.className = saved.liked ? 'fa-solid fa-heart' : 'fa-regular fa-heart';
                        const count = likeBtn.querySelector('.action-count');
                        if (count && saved.likeCount !== undefined) count.textContent = saved.likeCount;
                    }
                    const commentBtn = getPostCommentButton(post);
                    if (commentBtn && (Array.isArray(saved.comments) || saved.commentCount !== undefined)) {
                        const count = commentBtn.querySelector('.action-count');
                        if (count) {
                            count.textContent = Array.isArray(saved.comments)
                                ? formatCommentCount(countCommentsRecursive(saved.comments))
                                : saved.commentCount;
                        }
                    }
                    const shareBtn = Array.from(post.querySelectorAll('.action-btn')).find(b => b.querySelector('i.fa-paper-plane'));
                    if (shareBtn && saved.shareCount !== undefined) {
                        const count = shareBtn.querySelector('.action-count');
                        if (count) count.textContent = saved.shareCount;
                    }
                    const repostBtn = Array.from(post.querySelectorAll('.action-btn')).find(b => b.querySelector('i.fa-retweet'));
                    if (repostBtn && typeof saved.reposted === 'boolean') {
                        repostBtn.classList.toggle('reposted', saved.reposted);
                        const count = repostBtn.querySelector('.action-count');
                        if (count && saved.repostCount !== undefined) count.textContent = saved.repostCount;
                    }
                    const bookmarkBtn = Array.from(post.querySelectorAll('.action-btn')).find(b => b.querySelector('i.fa-bookmark'));
                    if (bookmarkBtn && typeof saved.bookmarked === 'boolean') {
                        bookmarkBtn.classList.toggle('bookmarked', saved.bookmarked);
                        const icon = bookmarkBtn.querySelector('i');
                        if (icon) icon.className = saved.bookmarked ? 'fa-solid fa-bookmark' : 'fa-regular fa-bookmark';
                    }
                }

                const followBtn = post.querySelector('.follow-btn');
                const author = (post.querySelector('.post-author-info h4')?.textContent || '').trim();
                const authorKey = author.toLowerCase();
                const acctUidForApply = (typeof getActiveAccountIdentity === 'function' ? getActiveAccountIdentity()?.id : null) || (typeof getCurrentViewerUserId === 'function' ? getCurrentViewerUserId() : null) || 'anon';
                const acctFollows = store.followsByAccount && store.followsByAccount[acctUidForApply];
                if (followBtn && authorKey && acctFollows) {
                    const savedVal = typeof acctFollows[authorKey] === 'boolean'
                        ? acctFollows[authorKey]
                        : (typeof acctFollows[author] === 'boolean' ? acctFollows[author] : null);
                    if (typeof savedVal === 'boolean') {
                        followBtn.classList.toggle('following', savedVal);
                        followBtn.textContent = savedVal ? 'Supporting...' : '+ SUPPORT';
                    }
                }
            });
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => {
                restoreAllSocialInteractions();
                syncTargetSupportsFromDatabase();
            });
        } else {
            restoreAllSocialInteractions();
            syncTargetSupportsFromDatabase();
        }

        function setHomeFeedFloatingActionsVisible(visible) {
            document.querySelectorAll('.home-feed-floating-action').forEach(button => {
                button.style.display = visible ? 'flex' : 'none';
            });
        }

        setHomeFeedFloatingActionsVisible(true);

        function openMessageFloaterPage() {
            setHomeFeedFloatingActionsVisible(false);
            const feed = document.getElementById('messageFloaterFeed');
            if (feed && !feed.dataset.uploadersInitialized && typeof initFeedMediaUploaders === 'function') {
                initFeedMediaUploaders('#messageFloaterFeed');
                feed.dataset.uploadersInitialized = 'true';
            }
            const page = document.getElementById('messageFloaterPage');
            if (page) {
                page.style.display = 'block';
                page.scrollTop = 0;
            }
        }

        function closeMessageFloaterPage() {
            const page = document.getElementById('messageFloaterPage');
            if (page) {
                page.style.display = 'none';
            }
            const socialPage = document.getElementById('socialMediaPage');
            const socialFeed = document.getElementById('socialFeed');
            if (socialPage && socialPage.style.display !== 'none' && socialFeed && socialFeed.style.display !== 'none') {
                setHomeFeedFloatingActionsVisible(true);
            }
        }

        // ── PROFILE / FEED TOGGLE LOGIC ──
        let activeView = 'home'; // 'home' or 'user'


        function syncUserCategoryHeaderHeight() {
            const hdr = document.querySelector('#userProfilePage > .company-category-header');
            if (hdr) {
                const h = hdr.getBoundingClientRect().height;
                if (h > 0) {
                    document.documentElement.style.setProperty('--user-cat-header-h', h + 'px');
                }
            }
        }
        window.addEventListener('resize', syncUserCategoryHeaderHeight);
        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(syncUserCategoryHeaderHeight).catch(() => {});
        }

        function toggleUserPage() {
            if (typeof window.renderDbFeedInto === 'function') { void window.renderDbFeedInto('userFeed', 'mine'); }
            setHomeFeedFloatingActionsVisible(false);
            const userPage = document.getElementById('userProfilePage');
            const companyPage = document.getElementById('personalProfilePage');
            const homeFeed = document.getElementById('socialFeed');
            const header = document.getElementById('mainHeader');
            const footer = document.querySelector('.fixed-footer');

            if (activeView === 'user') {
                activeView = 'home';
                try { localStorage.setItem('infinityActivePageView', 'home'); } catch {}
                userPage.style.display = 'none';
                if (companyPage) companyPage.style.display = 'none';
                homeFeed.style.display = 'flex';
                footer.style.display = 'flex';
                header.classList.remove('hidden');
            } else {
                activeView = 'user';
                try { localStorage.setItem('infinityActivePageView', 'business'); } catch {}
                userPage.style.display = 'block';
                if (companyPage) companyPage.style.display = 'none';
                homeFeed.style.display = 'none';
                footer.style.display = 'none';
                header.classList.add('hidden'); // Completely removes header from layout flow
                const _bizInfoBtn = document.querySelector('#userProfilePage > .company-category-header .company-cat-btn:nth-child(1)');
                if (typeof switchUserCategory === 'function') {
                    switchUserCategory('info', _bizInfoBtn);
                }
                syncUserCategoryHeaderHeight();
                window.scrollTo(0, 0);
                if (typeof window.checkActiveFeedShimmer === 'function') window.checkActiveFeedShimmer();
            }
        }

        function switchUserCategory(category, element) {
            // Detect if this is called from Info Hub overlay or personal profile
            const isInfoHub = element && element.closest('#allInfoHubOverlay');

            if (isInfoHub) {
                // ── INFO HUB CONTEXT ──
                document.querySelectorAll('#allInfoHubOverlay .company-cat-btn').forEach(btn => {
                    btn.classList.remove('active');
                    btn.style.background = 'rgba(0, 240, 255, 0.05)';
                    btn.style.borderColor = 'rgba(0, 240, 255, 0.3)';
                    btn.style.color = 'rgba(255, 255, 255, 0.7)';
                });

                if (element) {
                    element.classList.add('active');
                    element.style.background = 'rgba(0, 240, 255, 0.2)';
                    element.style.borderColor = '#00f0ff';
                    element.style.color = '#fff';
                }

                const footerTabs = document.querySelector('#allInfoHubOverlay .app-footer');
                const searchActionBar = document.getElementById('allInfoSearchActionBar');

                if (category === 'feed') {
                    if (searchActionBar) searchActionBar.style.display = 'none';
                    document.querySelectorAll('#allInfoHubOverlay .view-section').forEach(sec => sec.style.display = 'none');
                    if (footerTabs) footerTabs.style.display = 'none';
                    const userFeedSection = moveUserFeedToInfoHub();
                    if (userFeedSection) userFeedSection.style.display = 'block';
                } else {
                    // INFO tab
                    if (searchActionBar) searchActionBar.style.display = 'flex';
                    if (footerTabs) footerTabs.style.display = 'flex';
                    restoreUserFeedFromInfoHub();
                    const userFeedSection = document.getElementById('userFeedSection');
                    if (userFeedSection) userFeedSection.style.display = 'none';
                    const activeSubSection = document.getElementById(typeof currentAllInfoTab !== 'undefined' ? currentAllInfoTab : 'info-view-all');
                    if (activeSubSection) {
                        activeSubSection.style.display = 'block';
                    } else {
                        const firstView = document.querySelector('#allInfoHubOverlay .view-section');
                        if (firstView) firstView.style.display = 'block';
                    }
                }
                return;
            }

            // ── PERSONAL PROFILE CONTEXT (original logic) ──
            const userCatButtons = document.querySelectorAll('#userProfilePage .company-cat-btn');
            userCatButtons.forEach(btn => btn.classList.remove('active'));
            if (element) element.classList.add('active');

            const infoSection = document.getElementById('userInfoSection');
            const feedSection = document.getElementById('userFeedSection');

            if (category === 'info') {
                if (infoSection) infoSection.style.display = 'block';
                if (feedSection) feedSection.style.display = 'none';
            } else if (category === 'feed') {
                if (infoSection) infoSection.style.display = 'none';
                if (feedSection) feedSection.style.display = 'block';
                syncUserCategoryHeaderHeight();
                if (typeof window.syncBusinessFeedHeader === 'function') {
                    window.syncBusinessFeedHeader();
                }
            } else if (category === 'activity') {
                window.open('https://www.haisuperhero.com', '_blank');
                return;
            }
        }

        function closeAllAppOverlaysForFooter() {
            document.body.classList.remove('viewing-other-profile');
            const __footerEl = document.querySelector('.fixed-footer');
            if (__footerEl) __footerEl.style.display = 'flex';
            const overlayIds = [
                'buildTeamsOverlay',
                'joinTeamsOverlay',
                'accountPaymentHistoryOverlay',
                'teamChatOverlay',
                'individualOverlay',
                'individualChatOverlay',
                'myselfOverlay',
                'joinNetworkOverlay',
                'networkChatOverlay',
                'authorProfileOverlay',
                'shareAccountsOverlay',
                'userMenuOverlay',
                'workerProfileOverlay',
                'visitorFeedPage',
                'homeJobsHubPage',
                'playgroundTeamPage',
                'viewOnlyImagesPage',
                'viewOnlyUploadModal',
                'studentQuestionsPage',
                'sqAskModal',
                'sqAnswerModal',
                'allInfoHubOverlay',
                'all-info-item-detail-page',
                'all-info-add-modal',
                'productHubOverlay',
                'product-item-detail-page',
                'product-add-modal',
                'serviceHubOverlay',
                'service-item-detail-page',
                'service-add-modal',
                'vacancyHubOverlay',
                'vacancy-item-detail-page',
                'vacancy-add-modal',
                'fullScreenViewer',
                'postCommentsOverlay',
                'marketQueryContactModal',
                'postCreatorModal',
                'shareModalOverlay',
                'businessEditModal',
                'authorProfileOverlay'
            ];
            overlayIds.forEach(id => {
                const el = document.getElementById(id);
                if (el) el.style.display = 'none';
            });
            const catHdr = document.getElementById('spaceCategoryHeader');
            if (catHdr) catHdr.style.display = 'none';
            document.getElementById('spaceCategoryEmpty')?.remove();
            const up = document.getElementById('userProfilePage');
            if (up) up.style.display = 'none';
            const pp = document.getElementById('personalProfilePage');
            if (pp) pp.style.display = 'none';
            if (typeof window.closeNetworkAccountSwitcher === 'function') window.closeNetworkAccountSwitcher();
            if (typeof window.closeNetworkRecipientMenu === 'function') window.closeNetworkRecipientMenu();
        }


        let homeHeaderSelectedType = 'all';
        let homeHeaderSearchQuery = '';
        let homeHeaderUserSearchTimer = null;

        window.toggleHomeHeaderFilterDropdown = function (event) {
            if (event) event.stopPropagation();
            const dd = document.getElementById('homeHeaderFilterDropdown');
            if (!dd) return;
            dd.style.display = dd.style.display === 'none' || !dd.style.display ? 'block' : 'none';
        };

        document.addEventListener('click', function (event) {
            const combo = document.getElementById('headerSearchCombo');
            const dd = document.getElementById('homeHeaderFilterDropdown');
            if (dd && dd.style.display !== 'none' && combo && !combo.contains(event.target)) {
                dd.style.display = 'none';
            }
        });

        window.selectHomeHeaderFilterType = function (type, label, btnEl) {
            homeHeaderSelectedType = type || 'all';
            const dd = document.getElementById('homeHeaderFilterDropdown');
            if (dd) {
                dd.querySelectorAll('.header-filter-option').forEach(opt => {
                    opt.classList.toggle('active', opt === btnEl || opt.dataset.filterType === homeHeaderSelectedType);
                });
                dd.style.display = 'none';
            }
            const input = document.getElementById('homeHeaderSearchInput');
            if (input) {
                input.placeholder = homeHeaderSelectedType === 'all'
                    ? 'Search ∞username...'
                    : `Filter: ${label} (or ∞username)...`;
            }
            if (typeof window.ensureHomeFilteredTypeLoaded === 'function' && homeHeaderSelectedType !== 'all') { void window.ensureHomeFilteredTypeLoaded(homeHeaderSelectedType); }
            window.applyHomeHeaderFilters();
        };

        let homeHeaderSearchAbort = null;
        window.__homeHeaderMatchedAuthorIds = window.__homeHeaderMatchedAuthorIds || new Set();
        window.__homeHeaderMatchedHandles = window.__homeHeaderMatchedHandles || new Set();
        window.__homeHeaderSearchLoading = false;
        window.handleHomeHeaderSearch = function (value) {
            homeHeaderSearchQuery = String(value || '').trim().toLowerCase().replace(/^(?:♾️|♾|∞|@)+/u, '').trim();
            window.__homeHeaderMatchedAuthorIds = new Set();
            window.__homeHeaderMatchedHandles = new Set();
            if (homeHeaderUserSearchTimer) clearTimeout(homeHeaderUserSearchTimer);
            if (homeHeaderSearchAbort) {
                try { homeHeaderSearchAbort.abort(); } catch {}
                homeHeaderSearchAbort = null;
            }
            const resultsEl = document.getElementById('homeHeaderUserResults');
            if (!homeHeaderSearchQuery) {
                window.__homeHeaderSearchLoading = false;
                if (resultsEl) {
                    resultsEl.innerHTML = '';
                    resultsEl.style.display = 'none';
                }
                window.applyHomeHeaderFilters();
                return;
            }
            window.__homeHeaderSearchLoading = true;
            window.applyHomeHeaderFilters();
            const querySnapshot = homeHeaderSearchQuery;
            void (async () => {
                const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
                homeHeaderSearchAbort = controller;
                try {
                    const res = await fetch('/api/teams/search-users?q=' + encodeURIComponent(querySnapshot), {
                        credentials: 'include',
                        cache: 'no-store',
                        signal: controller ? controller.signal : undefined
                    });
                    if (!res.ok) {
                        if (querySnapshot === homeHeaderSearchQuery) {
                            window.__homeHeaderSearchLoading = false;
                            window.applyHomeHeaderFilters();
                        }
                        return;
                    }
                    const json = await res.json();
                    const users = (json && json.success && Array.isArray(json.data)) ? json.data : [];
                    if (!resultsEl || !homeHeaderSearchQuery || querySnapshot !== homeHeaderSearchQuery) return;

                    // Record matched author IDs & normalized handles so posts match reliably even across email/display_name/username
                    const matchedIds = [];
                    users.slice(0, 8).forEach(u => {
                        const uid = String(u && u.id || '').trim();
                        if (uid) {
                            window.__homeHeaderMatchedAuthorIds.add(uid);
                            matchedIds.push(uid);
                        }
                        [u && u.username, u && u.display_name, u && u.email].forEach(val => {
                            const norm = String(val || '').toLowerCase().replace(/(?:♾️|♾|∞|@)/gu, '').replace(/[\s_-]+/g, '').trim();
                            if (norm) window.__homeHeaderMatchedHandles.add(norm);
                        });
                    });

                    // Sync any cached posts for matched authors into #socialFeed immediately
                    const feedEl = document.getElementById('socialFeed');
                    if (feedEl && window.__infinityCache && typeof buildDbPostCard === 'function' && matchedIds.length > 0) {
                        const cacheFrag = document.createDocumentFragment();
                        matchedIds.forEach(uid => {
                            const list = window.__infinityCache.postsByAuthorId?.get?.(uid) || [];
                            list.forEach(p => {
                                if (!p || !p.id) return;
                                const pidEsc = String(p.id).replace(/"/g, '');
                                if (feedEl.querySelector('.social-post-card[data-post-id="' + pidEsc + '"]')) return;
                                const built = buildDbPostCard(p);
                                if (built) {
                                    built.dataset.dbSynced = 'true';
                                    cacheFrag.appendChild(built);
                                }
                            });
                        });
                        if (cacheFrag.childNodes.length > 0) {
                            feedEl.appendChild(cacheFrag);
                        }
                    }

                    // Re-apply immediately with matched IDs + cached posts
                    window.applyHomeHeaderFilters();

                    // Guarantee DB posts exist in #socialFeed for matched users (fetch directly from DB when searching)
                    if (feedEl && typeof buildDbPostCard === 'function' && matchedIds.length > 0) {
                        await Promise.all(matchedIds.slice(0, 5).map(async (uid) => {
                            try {
                                const pRes = await fetch('/api/posts/feed?feed_type=author&author_id=' + encodeURIComponent(uid) + '&limit=all', {
                                    credentials: 'include',
                                    cache: 'no-store',
                                    signal: controller ? controller.signal : undefined
                                });
                                if (!pRes.ok) return;
                                const pJson = await pRes.json();
                                const authorPosts = (pJson && pJson.success && Array.isArray(pJson.data)) ? pJson.data : [];
                                if (authorPosts.length === 0) return;
                                if (window.__infinityCache?.postsByAuthorId) {
                                    window.__infinityCache.postsByAuthorId.set(uid, authorPosts.slice());
                                }
                                const frag = document.createDocumentFragment();
                                authorPosts.forEach(p => {
                                    if (!p || !p.id) return;
                                    const pidEsc = String(p.id).replace(/"/g, '');
                                    if (feedEl.querySelector('.social-post-card[data-post-id="' + pidEsc + '"]')) return;
                                    const built = buildDbPostCard(p);
                                    if (built) {
                                        built.dataset.dbSynced = 'true';
                                        frag.appendChild(built);
                                    }
                                });
                                if (frag.childNodes.length > 0) {
                                    feedEl.appendChild(frag);
                                }
                            } catch {}
                        }));
                    }

                    if (querySnapshot !== homeHeaderSearchQuery) return;
                    window.__homeHeaderSearchLoading = false;
                    window.applyHomeHeaderFilters();

                    if (users.length === 0) {
                        resultsEl.innerHTML = '';
                        resultsEl.style.display = 'none';
                        return;
                    }
                    resultsEl.innerHTML = '';
                    users.slice(0, 8).forEach(u => {
                        const row = document.createElement('div');
                        row.style.cssText = 'display:flex;align-items:center;gap:10px;padding:10px 12px;margin-bottom:6px;background:#11131a;border:1px solid rgba(0,240,255,0.28);border-radius:10px;cursor:pointer;';
                        const displayName = String(u.display_name || u.username || 'User').trim();
                        const username = String(u.username || '').replace(/^(?:♾️|♾|∞|@)+/u, '').trim();
                        const initial = displayName.charAt(0).toUpperCase() || 'U';
                        const avatarHtml = u.avatar_url
                            ? `<img src="${escapeHtml(u.avatar_url)}" alt="" style="width:36px;height:36px;border-radius:50%;object-fit:cover;flex-shrink:0;" />`
                            : `<div style="width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,#00f0ff,#ff007f);color:#fff;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0;">${escapeHtml(initial)}</div>`;
                        const avatarTag = String(u.avatar_tag || '@AVATAR').trim();
                        const allAvatars = Array.isArray(u.avatars) ? u.avatars : [];
                        const hasMulti = Boolean(u.has_multiple_avatars || allAvatars.length > 1);
                        const plusHtml = hasMulti
                            ? `<button type="button" onclick="event.stopPropagation(); var ex=this.parentElement.nextElementSibling; if(ex){ex.style.display=ex.style.display==='flex'?'none':'flex';}" title="View all avatars" aria-label="View all avatars" style="display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;margin-left:5px;border-radius:4px;border:1px solid rgba(250,204,21,0.55);background:rgba(250,204,21,0.14);color:#facc15;font-size:0.78rem;font-weight:900;line-height:1;cursor:pointer;vertical-align:middle;">+</button>`
                            : '';
                        const extraAvatarsHtml = hasMulti
                            ? `<div style="display:none;flex-wrap:wrap;gap:4px;margin-top:4px;">${allAvatars.map(a => `<span style="padding:1px 6px;border-radius:999px;background:rgba(250,204,21,0.12);border:1px solid rgba(250,204,21,0.35);color:#facc15;font-size:0.7rem;font-weight:700;">${escapeHtml(a)}</span>`).join('')}</div>`
                            : '';
                        const areaOfRegion = String(u.area_of_region || '').trim();
                        const regionHtml = areaOfRegion
                            ? `<div style="color:#d1d5db;font-size:0.76rem;display:flex;align-items:center;gap:5px;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><i class="fa-solid fa-map-location-dot" style="color:#cbd5e1;flex-shrink:0;"></i><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(areaOfRegion)}</span></div>`
                            : '';
                        row.innerHTML = `${avatarHtml}<div style="min-width:0;flex:1;"><div style="color:#fff;font-weight:700;font-size:0.9rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(displayName)}</div><div style="color:rgba(0,240,255,0.85);font-size:0.78rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">∞${escapeHtml(username)}</div><div style="color:#facc15;font-weight:700;font-size:0.78rem;display:flex;align-items:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><span>${escapeHtml(avatarTag)}</span>${plusHtml}</div>${extraAvatarsHtml}${regionHtml}</div>`;
                        row.addEventListener('click', () => {
                            const resultsDropdown = document.getElementById('homeHeaderUserResults');
                            if (resultsDropdown) {
                                resultsDropdown.style.display = 'none';
                                resultsDropdown.innerHTML = '';
                            }
                            if (typeof window.openProfileFromAccountEntity === 'function') {
                                window.openProfileFromAccountEntity({
                                    id: String(u.id || ''),
                                    owner_id: String(u.id || ''),
                                    username: username,
                                    display_name: displayName,
                                    avatar_url: u.avatar_url || '',
                                    account_type: String(u.account_type || 'personal').toLowerCase(),
                                });
                            }
                        });
                        resultsEl.appendChild(row);
                    });
                    resultsEl.style.display = 'block';
                } catch {
                    if (querySnapshot === homeHeaderSearchQuery) {
                        window.__homeHeaderSearchLoading = false;
                        window.applyHomeHeaderFilters();
                    }
                }
            })();
        };



        window.__infinityCache = window.__infinityCache || {
            allHomeLoaded: false,
            homePosts: [],
            productPosts: [],
            servicePosts: [],
            postsByAuthorId: new Map(),
            workerProfiles: new Map(),
            contacts: new Map(),
            avatars: new Map(),
            prefetchStarted: false
        };

        function indexInfinityHomePosts(posts) {
            const cache = window.__infinityCache;
            cache.homePosts = Array.isArray(posts) ? posts.slice() : [];
            cache.productPosts = [];
            cache.servicePosts = [];
            cache.postsByAuthorId.clear();
            cache.homePosts.forEach(p => {
                if (!p) return;
                const typeTokens = [
                    ...String(p.type || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean),
                    ...(Array.isArray(p.types) ? p.types.map(t => String(t).toLowerCase().trim()).filter(Boolean) : [])
                ];
                if (typeTokens.includes('product')) {
                    cache.productPosts.push(p);
                }
                if (typeTokens.includes('service')) {
                    cache.servicePosts.push(p);
                }
                const aid = String(p.author?.id || p.author_id || '').trim();
                if (aid) {
                    if (!cache.postsByAuthorId.has(aid)) cache.postsByAuthorId.set(aid, []);
                    cache.postsByAuthorId.get(aid).push(p);
                }
            });
            cache.allHomeLoaded = true;
        }

        function addPostToInfinityCache(post) {
            if (!post || !post.id) return;
            const cache = window.__infinityCache;
            const pid = String(post.id);
            if (!cache.homePosts.some(p => String(p?.id) === pid)) {
                cache.homePosts.unshift(post);
                indexInfinityHomePosts(cache.homePosts);
            }
        }

        async function prefetchWorkerProfileBundle(uid) {
            const id = String(uid || '').trim();
            if (!id) return;
            const cache = window.__infinityCache;
            const jobs = [];
            if (!cache.workerProfiles.has(id)) {
                jobs.push(
                    fetch('/api/worker/profile?user_id=' + encodeURIComponent(id), { credentials: 'include', cache: 'no-store' })
                        .then(r => r.ok ? r.json() : null)
                        .then(j => { if (j && j.success && j.data) cache.workerProfiles.set(id, j.data); })
                        .catch(() => {})
                );
            }
            if (!cache.contacts.has(id)) {
                jobs.push(
                    fetch('/api/profile/contact?user_id=' + encodeURIComponent(id), { credentials: 'include', cache: 'no-store' })
                        .then(r => r.ok ? r.json() : null)
                        .then(j => { if (j && j.success && j.data) cache.contacts.set(id, j.data); })
                        .catch(() => {})
                );
            }
            if (!cache.avatars.has(id)) {
                jobs.push(
                    fetch('/api/profile/avatar?user_id=' + encodeURIComponent(id), { credentials: 'include', cache: 'no-store' })
                        .then(r => r.ok ? r.json() : null)
                        .then(j => { if (j && j.success && j.data && j.data.avatar_url) cache.avatars.set(id, j.data.avatar_url); })
                        .catch(() => {})
                );
            }
            await Promise.all(jobs);
        }

        async function prefetchAllSiteDataInBackground() {
            const cache = window.__infinityCache;
            if (cache.prefetchStarted) return;
            cache.prefetchStarted = true;
            try {
                // Pre-render Product Hub feed & Business All Items feed from cache immediately
                if (typeof renderProductHubFeed === 'function') {
                    void renderProductHubFeed();
                }
                if (typeof renderServiceHubFeed === 'function') {
                    void renderServiceHubFeed();
                }
                const bizUid = typeof getBusinessCatalogUserId === 'function' ? getBusinessCatalogUserId() : '';
                if (bizUid && typeof renderBusinessAllItemsProductFeed === 'function') {
                    void renderBusinessAllItemsProductFeed(bizUid);
                }
                if (bizUid && typeof renderBusinessAllItemsServiceFeed === 'function') {
                    void renderBusinessAllItemsServiceFeed(bizUid);
                }
                if (bizUid && typeof window.loadBusinessCatalogFromDatabase === 'function') {
                    void window.loadBusinessCatalogFromDatabase();
                }

                // Collect all Work (creator) account IDs from home posts + active session
                const creatorIds = new Set();
                cache.homePosts.forEach(p => {
                    if (String(p?.author?.account_type || '').toLowerCase() === 'creator' && (p?.author?.id || p?.author_id)) {
                        creatorIds.add(String(p.author?.id || p.author_id));
                    }
                });
                try {
                    const sessions = JSON.parse(localStorage.getItem('infinityAccountSessions') || '{}') || {};
                    if (sessions.creator?.profile?.id) creatorIds.add(String(sessions.creator.profile.id));
                } catch {}

                await Promise.all(Array.from(creatorIds).map(id => prefetchWorkerProfileBundle(id)));
            } catch {}
        }
        window.prefetchAllSiteDataInBackground = prefetchAllSiteDataInBackground;


        window.ensureHomeFilteredTypeLoaded = async function (filterType) {
            if (window.__infinityCache && window.__infinityCache.allHomeLoaded) return;
            const typeKey = String(filterType || '').trim().toLowerCase();
            if (!typeKey || typeKey === 'all') return;
            const feedEl = document.getElementById('socialFeed');
            if (!feedEl) return;
            try {
                const res = await fetch(`/api/posts/feed?feed_type=home&post_type=${encodeURIComponent(typeKey)}&limit=all`, {
                    credentials: 'include',
                    cache: 'no-store'
                });
                if (!res.ok) return;
                const json = await res.json();
                if (!json || !json.success || !Array.isArray(json.data)) return;
                const fragment = document.createDocumentFragment();
                json.data.forEach(post => {
                    if (!post || !post.id) return;
                    if (feedEl.querySelector(`.social-post-card[data-post-id="${post.id}"]`)) return;
                    fragment.appendChild(buildDbPostCard(post));
                });
                if (fragment.childNodes.length > 0) {
                    feedEl.appendChild(fragment);
                }
                if (typeof window.applyHomeHeaderFilters === 'function' && activeView === 'home' && !feedEl.classList.contains('matrix-grid') && document.getElementById('spaceCategoryHeader')?.style.display !== 'flex') {
                    window.applyHomeHeaderFilters();
                }
            } catch {}
        };


        function postCardMatchesType(post, targetType) {
            if (!post || !targetType || targetType === 'all') return true;
            const t = String(targetType).toLowerCase().trim();
            const rawTypes = String(post.dataset.types || post.getAttribute('data-type') || 'text').toLowerCase();
            const list = rawTypes.split(',').map(s => s.trim()).filter(Boolean);
            if (t === 'image') {
                if (!list.includes('image')) return false;
                const imgEl = post.querySelector(':scope > .post-media-container img, .post-media-container img');
                return Boolean(imgEl && imgEl.getAttribute('src') && imgEl.getAttribute('src').trim() !== '');
            }
            if (t === 'video') {
                if (!list.includes('video')) return false;
                const vidEl = post.querySelector(':scope > .post-media-container video, :scope > .post-media-container iframe, .post-media-container video, .post-media-container iframe');
                if (!vidEl) return false;
                const srcAttr = vidEl.getAttribute('src') || vidEl.querySelector('source')?.getAttribute('src') || '';
                return srcAttr.trim() !== '';
            }
            if (list.includes(t)) return true;
            if (t === 'job') {
                const txt = String(post.querySelector('.post-text')?.textContent || '').toLowerCase();
                if (txt.includes('#jobrelated')) return true;
            }
            return false;
        }

        window.syncPinnedWelcomeVisibility = function () {
            const card = document.getElementById('homePinnedWelcomeCard');
            const feed = document.getElementById('socialFeed');
            if (!card || !feed) return;
            const spaceHdrOpen = document.getElementById('spaceCategoryHeader')?.style.display === 'flex';
            const isMatrix = feed.classList.contains('matrix-grid');
            const typeFiltered = typeof homeHeaderSelectedType !== 'undefined' && homeHeaderSelectedType !== 'all';
            const hasSearch = typeof homeHeaderSearchQuery !== 'undefined' && Boolean(homeHeaderSearchQuery);
            const show = (typeof activeView === 'undefined' || activeView === 'home') && !spaceHdrOpen && !isMatrix && !typeFiltered && !hasSearch;
            card.style.display = show ? 'flex' : 'none';
            const jobsBlinkEl = document.getElementById('homeJobsBlinkText');
            if (jobsBlinkEl) {
                const imgIcon = document.getElementById('imageHeaderIcon');
                const vidIcon = document.getElementById('videoHeaderIcon');
                const inMediaFilter = isMatrix || (imgIcon && imgIcon.style.display === 'block') || (vidIcon && vidIcon.style.display === 'block');
                jobsBlinkEl.style.display = inMediaFilter ? 'none' : '';
            }
        };

        window.applyHomeHeaderFilters = function () {
            const feed = document.getElementById('socialFeed');
            if (!feed) return;
            feed.classList.remove('matrix-grid');
            feed.style.display = 'flex';
            const posts = feed.querySelectorAll('.social-post-card');
            let visibleCount = 0;
            posts.forEach(post => {
                if (post.dataset.voiImageFeed === 'true' && homeHeaderSelectedType !== 'image') {
                    post.style.display = 'none';
                    return;
                }
                const matchesType = postCardMatchesType(post, homeHeaderSelectedType);

                let matchesUser = true;
                if (homeHeaderSearchQuery) {
                    const normQ = homeHeaderSearchQuery.replace(/[\s_-]+/g, '');
                    const dsAuthorId = String(post.dataset.authorId || post.dataset.userId || '').trim();
                    const dsUser = String(post.dataset.authorUsername || '').toLowerCase();
                    const dsDisplay = String(post.dataset.authorDisplayName || '').toLowerCase();
                    const dsEmail = String(post.dataset.authorEmail || '').toLowerCase();
                    const h4Text = String(post.querySelector('.post-author-info h4')?.textContent || '')
                        .toLowerCase()
                        .replace(/(?:♾️|♾|∞|@)/gu, '');
                    const avatarHandleText = String(post.querySelector('.post-avatar-handle')?.textContent || '')
                        .toLowerCase()
                        .replace(/(?:♾️|♾|∞|@)/gu, '');
                    const matchedByAuthorId = Boolean(dsAuthorId && window.__homeHeaderMatchedAuthorIds && window.__homeHeaderMatchedAuthorIds.has(dsAuthorId));
                    const matchedByResolvedHandle = Boolean(
                        window.__homeHeaderMatchedHandles && window.__homeHeaderMatchedHandles.size > 0 && (
                            (dsUser && window.__homeHeaderMatchedHandles.has(dsUser.replace(/[\s_-]+/g, '')))
                            || (dsDisplay && window.__homeHeaderMatchedHandles.has(dsDisplay.replace(/[\s_-]+/g, '')))
                            || (dsEmail && window.__homeHeaderMatchedHandles.has(dsEmail.replace(/[\s_-]+/g, '')))
                        )
                    );
                    matchesUser = matchedByAuthorId
                        || matchedByResolvedHandle
                        || dsUser.includes(homeHeaderSearchQuery)
                        || dsDisplay.includes(homeHeaderSearchQuery)
                        || dsEmail.includes(homeHeaderSearchQuery)
                        || h4Text.includes(homeHeaderSearchQuery)
                        || avatarHandleText.includes(homeHeaderSearchQuery)
                        || (normQ && (
                            dsUser.replace(/[\s_-]+/g, '').includes(normQ)
                            || dsDisplay.replace(/[\s_-]+/g, '').includes(normQ)
                            || dsEmail.replace(/[\s_-]+/g, '').includes(normQ)
                            || h4Text.replace(/[\s_-]+/g, '').includes(normQ)
                            || avatarHandleText.replace(/[\s_-]+/g, '').includes(normQ)
                        ));
                }

                const show = matchesType && matchesUser;
                post.style.display = show ? 'flex' : 'none';
                if (show) visibleCount++;
            });

            let emptyEl = document.getElementById('homeHeaderEmptyState');
            if (visibleCount === 0) {
                if (!emptyEl) {
                    emptyEl = document.createElement('p');
                    emptyEl.id = 'homeHeaderEmptyState';
                    emptyEl.style.cssText = 'padding:24px 16px;color:#aaa;text-align:center;';
                    feed.after(emptyEl);
                }
                const isFiltering = Boolean(homeHeaderSearchQuery || (typeof homeHeaderSelectedType !== 'undefined' && homeHeaderSelectedType !== 'all'));
                if (!isFiltering && !window.__infinityHomeFeedLoaded) {
                    emptyEl.style.display = 'none';
                } else if (homeHeaderSearchQuery && window.__homeHeaderSearchLoading) {
                    emptyEl.textContent = 'Loading posts...';
                    emptyEl.style.display = 'block';
                } else {
                    emptyEl.textContent = isFiltering ? 'No matching posts found.' : 'No posts yet.';
                    emptyEl.style.display = 'block';
                }
            } else if (emptyEl) {
                emptyEl.style.display = 'none';
            }
            if (typeof window.syncPinnedWelcomeVisibility === 'function') window.syncPinnedWelcomeVisibility();
            if (typeof window.syncProgressiveHomeFeed === 'function') window.syncProgressiveHomeFeed();
        };

        function filterFeed(type, element) {
            closeAllAppOverlaysForFooter();
            document.body.classList.remove('viewing-other-profile');
            const __ffFooter = document.querySelector('.fixed-footer');
            if (__ffFooter) __ffFooter.style.display = 'flex';
            activeView = 'home';
            isMarketOpen = false;
            isJobsOpen = false;
            const _mp = document.getElementById('marketMatrixPage'); if (_mp) _mp.style.display = 'none';
            const _jp = document.getElementById('jobsMatrixPage'); if (_jp) _jp.style.display = 'none';
            const _sp = document.getElementById('socialMediaPage'); if (_sp) _sp.style.display = 'flex';
            const _mh = document.getElementById('mainHeader'); if (_mh) _mh.classList.remove('hidden');
            restoreFeedOriginalOrder(document.getElementById('socialFeed'));
            if (type === 'all') {
                homeHeaderSelectedType = 'all';
                homeHeaderSearchQuery = '';
                window.__homeHeaderMatchedAuthorIds = new Set();
                window.__homeHeaderMatchedHandles = new Set();
                window.__homeHeaderSearchLoading = false;
                const _hi = document.getElementById('homeHeaderSearchInput');
                if (_hi) { _hi.value = ''; _hi.placeholder = 'Search ∞username...'; }
                const _hr = document.getElementById('homeHeaderUserResults');
                if (_hr) { _hr.innerHTML = ''; _hr.style.display = 'none'; }
                const _he = document.getElementById('homeHeaderEmptyState');
                if (_he) _he.style.display = 'none';
                const _hdd = document.getElementById('homeHeaderFilterDropdown');
                if (_hdd) {
                    _hdd.style.display = 'none';
                    _hdd.querySelectorAll('.header-filter-option').forEach(opt => {
                        opt.classList.toggle('active', opt.dataset.filterType === 'all');
                    });
                }
            }
            const homeSelected = type === 'all' &&
                element?.querySelector('.footer-label')?.textContent.trim().toUpperCase() === 'HOME';
            setHomeFeedFloatingActionsVisible(homeSelected);

            if (document.getElementById('spaceCategoryHeader').style.display !== 'none') {
                document.getElementById('spaceCategoryHeader').style.display = 'none';
                document.getElementById('spaceCategoryEmpty')?.remove();
                restoreFeedOriginalOrder(document.getElementById('socialFeed'));
                document.getElementById('mainHeader').classList.remove('hidden');
                document.getElementById('marketMatrixPage').style.display = 'none';
            const hjhClose = document.getElementById('homeJobsHubPage'); if (hjhClose) hjhClose.style.display = 'none';
                const jp = document.getElementById('jobsMatrixPage');
                if (jp) jp.style.display = 'none';
                isMarketOpen = false;
                isJobsOpen = false;
            }

            document.querySelectorAll('.footer-item').forEach(item => item.classList.remove('active'));
            if (element) element.classList.add('active');

            // Close profile containers if open
            document.getElementById('userProfilePage').style.display = 'none';
            const _spClose = document.getElementById('studentProfilePage'); if (_spClose) _spClose.style.display = 'none';
            (document.getElementById('personalProfilePage') || { style: {} }).style.display = 'none';
            document.getElementById('socialFeed').style.display = 'flex';

            // Manage dynamic header icon visibility based on selected filter
            const imgIcon = document.getElementById('imageHeaderIcon');
            const vidIcon = document.getElementById('videoHeaderIcon');

            const jobsBlinkEl = document.getElementById('homeJobsBlinkText');
            if (type === 'image') {
                imgIcon.style.display = 'block';
                vidIcon.style.display = 'none';
                if (jobsBlinkEl) jobsBlinkEl.style.display = 'none';
            } else if (type === 'video') {
                imgIcon.style.display = 'none';
                vidIcon.style.display = 'block';
                if (jobsBlinkEl) jobsBlinkEl.style.display = 'none';
            } else {
                imgIcon.style.display = 'none';
                vidIcon.style.display = 'none';
                if (jobsBlinkEl) jobsBlinkEl.style.display = '';
            }

            let activeFeedSelector = '#socialFeed';
            if (activeView === 'user') {
                activeFeedSelector = '#userFeed';

            }

            const feedContainer = document.querySelector(activeFeedSelector);
            if (!feedContainer) return;

            const posts = feedContainer.querySelectorAll('.social-post-card');

            // TOGGLE 3x4 MATRIX GRID FOR MEDIA TYPES (Both images and videos use grid layout when filtered)
            if (type !== 'all') {
                feedContainer.classList.add('matrix-grid');
            } else {
                feedContainer.classList.remove('matrix-grid');
            }

            posts.forEach(post => {
                if (post.dataset.voiImageFeed === 'true' && type !== 'image') {
                    post.style.display = 'none';
                    return;
                }
                if (type === 'all' || postCardMatchesType(post, type)) {
                    post.style.display = 'flex';
                } else {
                    post.style.display = 'none';
                }
            });

            // Bind click listeners for full screen view on matrix grid items
            bindMatrixClickHandlers(feedContainer);
            if (typeof window.syncPinnedWelcomeVisibility === 'function') window.syncPinnedWelcomeVisibility();
            if (typeof window.syncProgressiveHomeFeed === 'function') window.syncProgressiveHomeFeed();

            window.scrollTo({
                top: 0,
                behavior: 'smooth'
            });
            if (typeof window.checkActiveFeedShimmer === 'function') window.checkActiveFeedShimmer();
        }

        // Delegated click handler for matrix grid items AND clicking any image/video inside normal feed posts
        if (!window.__infinityMatrixClickDelegated) {
            window.__infinityMatrixClickDelegated = true;
            document.addEventListener('click', (e) => {
                const mediaTarget = e.target?.closest?.('.social-post-card .post-media-container img, .social-post-card .post-media-container video');
                const matrixCard = e.target?.closest?.('.social-feed.matrix-grid .social-post-card');
                const card = matrixCard || mediaTarget?.closest?.('.social-post-card');
                if (!card) return;
                if (e.target.closest('.profile-feed-media-editor, .profile-feed-caption, button, a, input, textarea, select')) return;
                const hasMedia = Boolean(card.querySelector('.post-media-container img, .post-media-container video, .post-media-container iframe'));
                if (!hasMedia) return;
                e.preventDefault();
                e.stopPropagation();
                if (mediaTarget && mediaTarget.tagName === 'VIDEO') {
                    try { mediaTarget.pause(); } catch {}
                }
                openFullScreenViewer(card);
            }, true);
        }

        function bindMatrixClickHandlers(container) {
            if (!container) return;
            container.querySelectorAll('.social-post-card').forEach(card => {
                card.onclick = null;
                card.ontouchend = null;
            });
        }
        let isMarketOpen = false;
        let isJobsOpen = false;
        let lastMatrixSource = 'market';

        function toggleJobsPage() {
            closeAllAppOverlaysForFooter();
            setHomeFeedFloatingActionsVisible(false);
            const jobsPage = document.getElementById('jobsMatrixPage');
            const marketPage = document.getElementById('marketMatrixPage');
            const socialPage = document.getElementById('socialMediaPage');
            const header = document.getElementById('mainHeader');
            const jobsBtn = document.getElementById('jobsFooterBtn');

            document.getElementById('spaceCategoryHeader').style.display = 'none';
            document.getElementById('spaceCategoryEmpty')?.remove();
            document.getElementById('socialFeed').classList.remove('matrix-grid');
            document.querySelectorAll('#socialFeed .social-post-card').forEach(post => post.style.display = 'flex');

            document.getElementById('userProfilePage').style.display = 'none';
            const _spClose = document.getElementById('studentProfilePage'); if (_spClose) _spClose.style.display = 'none';
            (document.getElementById('personalProfilePage') || { style: {} }).style.display = 'none';

            isMarketOpen = false;
            isJobsOpen = true;
            lastMatrixSource = 'jobs';
            if (marketPage) marketPage.style.display = 'none';
            if (jobsPage) jobsPage.style.display = 'flex';
            if (socialPage) socialPage.style.display = 'none';
            if (header) header.classList.add('hidden');

            document.querySelectorAll('.footer-item').forEach(item => item.classList.remove('active'));
            if (jobsBtn) jobsBtn.classList.add('active');

            window.scrollTo(0, 0);
        }

        function openJobsCategory(subType, title) {
            setHomeFeedFloatingActionsVisible(false);
            const socialPage = document.getElementById('socialMediaPage');
            const feed = document.getElementById('socialFeed');
            const categoryHeader = document.getElementById('spaceCategoryHeader');
            const backBtn = categoryHeader ? categoryHeader.querySelector('button') : null;

            activeView = 'home';
            isMarketOpen = false;
            isJobsOpen = false;
            lastMatrixSource = 'jobs';
            document.getElementById('marketMatrixPage').style.display = 'none';
            const jp = document.getElementById('jobsMatrixPage');
            if (jp) jp.style.display = 'none';
            document.getElementById('userProfilePage').style.display = 'none';
            const _spClose = document.getElementById('studentProfilePage'); if (_spClose) _spClose.style.display = 'none';
            (document.getElementById('personalProfilePage') || { style: {} }).style.display = 'none';
            socialPage.style.display = 'flex';
            document.getElementById('mainHeader').classList.add('hidden');
            categoryHeader.style.display = 'flex';
            if (typeof window.syncPinnedWelcomeVisibility === 'function') window.syncPinnedWelcomeVisibility();
            if (backBtn) backBtn.innerHTML = '<i class="fa-solid fa-arrow-left"></i> SPACE';
            document.getElementById('spaceCategoryTitle').textContent = title;
            if (categoryHeader) {
                let addBtn = document.getElementById('spaceCategoryAddBtn');
                if (!addBtn) {
                    addBtn = document.createElement('button');
                    addBtn.id = 'spaceCategoryAddBtn';
                    addBtn.type = 'button';
                    addBtn.style.cssText = 'margin-left:auto;width:34px;height:34px;border-radius:50%;border:1px solid #ef4444;background:#dc2626;color:#fff;font-size:1rem;display:none;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;';
                    addBtn.innerHTML = '<i class="fa-solid fa-plus"></i>';
                    categoryHeader.appendChild(addBtn);
                }
                if (type === 'to-let' || type === 'free') {
                    addBtn.style.display = 'inline-flex';
                    addBtn.title = `Add ${title} Post`;
                    addBtn.onclick = () => {
                        if (typeof openPostCreatorModal === 'function') {
                            openPostCreatorModal();
                            const typeSel = document.getElementById('newPostType');
                            if (typeSel) {
                                typeSel.value = type;
                                if (typeof syncNewPostMediaInputs === 'function') syncNewPostMediaInputs();
                            }
                        }
                    };
                } else {
                    addBtn.style.display = 'none';
                    addBtn.onclick = null;
                }
            }
            feed.classList.remove('matrix-grid');

            const normalizeTok = (val) => String(val || '').replace(/^(?:♾️|♾|∞|@|user:|business:|creator:)+/gu, '').trim().toLowerCase();
            const expandedHandles = new Set();
            supportedHandles.forEach(h => {
                const n = normalizeTok(h);
                if (n) expandedHandles.add(n);
            });
            supportedTargets.forEach(t => {
                const n = normalizeTok(t);
                if (n) expandedHandles.add(n);
            });

            const posts = [...feed.querySelectorAll('.social-post-card')];
            let shownCount = 0;
            posts.forEach(post => {
                const authorId = String(post.dataset.authorId || post.dataset.userId || '').trim();
                const authorUsername = normalizeTok(post.dataset.authorUsername || '');
                const h4El = post.querySelector('.post-author-info h4');
                const h4Raw = String(h4El?.textContent || '').trim();
                const h4Norm = normalizeTok(h4Raw);
                const h4SpanNorm = normalizeTok(h4El?.querySelector('span')?.textContent || '');
                const h4FirstWordNorm = normalizeTok(h4Raw.split(/\s+/)[0] || '');

                const supportBtn = post.querySelector('.follow-btn, button[onclick*="toggleSupport"], .support-btn');
                const btnText = String(supportBtn?.textContent || '').trim().toLowerCase();
                const btnTarget = String(supportBtn?.dataset?.supportTarget || '').trim().toLowerCase();
                const btnTargetNorm = normalizeTok(btnTarget || (typeof getFollowButtonTargetKey === 'function' ? getFollowButtonTargetKey(supportBtn) : ''));
                const isBtnSupporting = Boolean(
                    supportBtn && (
                        supportBtn.classList.contains('following') ||
                        supportBtn.classList.contains('supporting') ||
                        btnText.includes('supporting') ||
                        btnText.includes('following')
                    )
                );

                const match =
                    isBtnSupporting ||
                    (authorId && supportedOwnerIds.has(authorId)) ||
                    (authorUsername && expandedHandles.has(authorUsername)) ||
                    (h4Norm && (expandedHandles.has(h4Norm) || supportedTargets.has(h4Raw.toLowerCase()))) ||
                    (h4SpanNorm && expandedHandles.has(h4SpanNorm)) ||
                    (h4FirstWordNorm && expandedHandles.has(h4FirstWordNorm)) ||
                    (btnTarget && supportedTargets.has(btnTarget)) ||
                    (btnTargetNorm && expandedHandles.has(btnTargetNorm));

                post.style.display = match ? 'flex' : 'none';
                if (match) shownCount += 1;
            });

            let emptyMessage = document.getElementById('spaceCategoryEmpty');
            if (!emptyMessage) {
                emptyMessage = document.createElement('p');
                emptyMessage.id = 'spaceCategoryEmpty';
                emptyMessage.style.cssText = 'padding:24px 16px;color:#aaa;text-align:center;';
                feed.after(emptyMessage);
            }
            const anyShown = posts.some(post => postCardMatchesType(post, subType));
            emptyMessage.textContent = anyShown ? '' : `No ${title.toLowerCase()} posts yet.`;
            emptyMessage.style.display = anyShown ? 'none' : 'block';
            feed.style.display = 'flex';
            document.querySelector('.fixed-footer').style.display = 'flex';
            window.scrollTo(0, 0);
            if (typeof window.checkActiveFeedShimmer === 'function') window.checkActiveFeedShimmer();
        }

        window.closeHomeJobsHubToFeed = function () {
            const hub = document.getElementById('homeJobsHubPage');
            if (hub) hub.style.display = 'none';
            const socialPage = document.getElementById('socialMediaPage');
            if (socialPage) socialPage.style.display = 'flex';
            const header = document.getElementById('mainHeader');
            if (header) header.classList.remove('hidden');
        };

        window.openHomeJobsHubPage = function () {
            closeAllAppOverlaysForFooter();
            setHomeFeedFloatingActionsVisible(false);
            const hub = document.getElementById('homeJobsHubPage');
            const marketPage = document.getElementById('marketMatrixPage');
            const jobsPage = document.getElementById('jobsMatrixPage');
            const socialPage = document.getElementById('socialMediaPage');
            const header = document.getElementById('mainHeader');
            if (marketPage) marketPage.style.display = 'none';
            if (jobsPage) jobsPage.style.display = 'none';
            isMarketOpen = false;
            isJobsOpen = false;
            const sch = document.getElementById('spaceCategoryHeader');
            if (sch) sch.style.display = 'none';
            const up = document.getElementById('userProfilePage');
            if (up) up.style.display = 'none';
            const sp = document.getElementById('studentProfilePage');
            if (sp) sp.style.display = 'none';
            const pp = document.getElementById('personalProfilePage');
            if (pp) pp.style.display = 'none';
            if (socialPage) socialPage.style.display = 'none';
            if (header) header.classList.add('hidden');
            if (hub) hub.style.display = 'flex';
            const ff = document.querySelector('.fixed-footer');
            if (ff) ff.style.display = 'flex';
            window.scrollTo(0, 0);
        };

        function toggleMarketPage() {
            closeAllAppOverlaysForFooter();
            const hjh = document.getElementById('homeJobsHubPage');
            if (hjh) hjh.style.display = 'none';
            setHomeFeedFloatingActionsVisible(false);
            const marketPage = document.getElementById('marketMatrixPage');
            const jobsPage = document.getElementById('jobsMatrixPage');
            if (jobsPage) jobsPage.style.display = 'none';
            isJobsOpen = false;
            lastMatrixSource = 'market';
            const socialPage = document.getElementById('socialMediaPage');
            const header = document.getElementById('mainHeader');
            const marketBtn = document.getElementById('marketFooterBtn');

            document.getElementById('spaceCategoryHeader').style.display = 'none';
            document.getElementById('socialFeed').classList.remove('matrix-grid');
            document.querySelectorAll('#socialFeed .social-post-card').forEach(post => post.style.display = 'flex');

            // Close any open profile views
            document.getElementById('userProfilePage').style.display = 'none';
            const _spClose = document.getElementById('studentProfilePage'); if (_spClose) _spClose.style.display = 'none';
            (document.getElementById('personalProfilePage') || { style: {} }).style.display = 'none';

            // Set market open state to true
            isMarketOpen = true;
            marketPage.style.display = 'flex';
            socialPage.style.display = 'none';
            header.classList.add('hidden');

            // Highlight Market in footer
            document.querySelectorAll('.footer-item').forEach(item => item.classList.remove('active'));
            marketBtn.classList.add('active');

            window.scrollTo(0, 0);
        }

        function escapePaymentHtml(val) {
            return String(val ?? '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');
        }

        function renderAccountPaymentHistory(list) {
            const container = document.getElementById('accountPaymentHistoryContent');
            if (!container) return;
            if (!Array.isArray(list) || list.length === 0) {
                container.className = '';
                container.style.display = 'flex';
                container.style.alignItems = 'center';
                container.style.justifyContent = 'center';
                container.style.padding = '24px 20px';
                container.style.textAlign = 'center';
                container.innerHTML = `<div style="color:#666666; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size:17px; font-weight:700; line-height:1.65; letter-spacing:0.4px; text-transform:uppercase;">NO PAYMENTS YET..<br>ORDER YOUR FIRST PRODUCT,<br>OR GET YOUR FIRST SERVICE DONE<br>TO START YOUR PAYMENTS</div>`;
                return;
            }
            window.__infinityPaymentHistoryList = list;
            container.className = 'bookings-requests-list';
            container.removeAttribute('style');
            container.innerHTML = list.map((item, idx) => {
                const isCompleted = String(item.status || '').toLowerCase() === 'completed';
                const isProduct = item.kind === 'product';
                const pClip = `payPaperClip-${idx}`;
                const fClip = `payFrontFlapClip-${idx}`;
                const lClip = `payLeftFlapClip-${idx}`;
                const rClip = `payRightFlapClip-${idx}`;
                const dateStr = item.created_at
                    ? new Date(item.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
                    : '';
                const tickSvg = `<span class="product-tick" aria-hidden="true"><svg viewBox="0 0 16 16"><polyline points="3.5 8.5 6.5 11.5 12.5 4.5" /></svg></span>`;
                return `
                    <div class="mobile-viewport">
                        <div class="envelope-wrapper">
                            <svg class="envelope-svg" viewBox="91 65 350 362" xmlns="http://www.w3.org/2000/svg">
                                <defs>
                                    <clipPath id="${pClip}">
                                        <polygon points="135,95 397,95 397,270 266,356 135,270" />
                                    </clipPath>
                                    <clipPath id="${fClip}">
                                        <path d="M 98,408 L 235,332 Q 266,380 297,332 L 434,408 Q 426,423 405,423 L 127,423 Q 106,423 98,408 Z" />
                                    </clipPath>
                                    <clipPath id="${lClip}">
                                        <path d="M 94,250 Q 94,238 103,246 L 235,332 L 98,408 Q 94,398 94,385 Z" />
                                    </clipPath>
                                    <clipPath id="${rClip}">
                                        <path d="M 438,250 Q 438,238 429,246 L 297,332 L 434,408 Q 438,398 438,385 Z" />
                                    </clipPath>
                                </defs>
                                <path d="M 95,248 L 245,78 Q 266,58 287,78 L 437,248 Z" fill="#F6BFD4" stroke="#681449" stroke-width="5.5" stroke-linejoin="round" />
                                <polygon points="95,248 266,185 437,248 437,410 95,410" fill="#681449" />
                                <g clip-path="url(#${pClip})">
                                    <polygon points="135,95 397,95 397,270 266,356 135,270" fill="#F2F3F5" />
                                    <path d="M 135,95 L 220,95 C 185,150 185,220 225,265 L 397,265 L 266,356 L 135,270 Z" fill="#E4E6EA" />
                                </g>
                                <polygon points="135,95 397,95 397,270 266,356 135,270" fill="none" stroke="#681449" stroke-width="5.5" stroke-linejoin="round" />
                                <line x1="173" y1="274" x2="253" y2="274" stroke="#681449" stroke-width="4.5" stroke-linecap="round" />
                                <g clip-path="url(#${lClip})">
                                    <rect x="90" y="235" width="150" height="180" fill="#F6BFD4" />
                                    <path d="M 94,255 C 125,275 110,335 145,355 C 175,372 150,395 120,408 L 94,408 Z" fill="#ECA3BF" opacity="0.65" />
                                </g>
                                <path d="M 94,250 Q 94,238 103,246 L 235,332 L 98,408 Q 94,398 94,385 Z" fill="none" stroke="#681449" stroke-width="5.5" stroke-linejoin="round" />
                                <g clip-path="url(#${rClip})">
                                    <rect x="290" y="235" width="150" height="180" fill="#F6BFD4" />
                                    <path d="M 438,255 C 405,275 420,335 385,355 C 355,372 380,395 410,408 L 438,408 Z" fill="#ECA3BF" opacity="0.65" />
                                </g>
                                <path d="M 438,250 Q 438,238 429,246 L 297,332 L 434,408 Q 438,398 438,385 Z" fill="none" stroke="#681449" stroke-width="5.5" stroke-linejoin="round" />
                                <g clip-path="url(#${fClip})">
                                    <rect x="95" y="330" width="345" height="95" fill="#F6BFD4" />
                                    <path d="M 105,405 C 145,385 170,398 205,375 C 240,352 250,395 285,382 C 320,370 345,405 395,385 L 434,408 L 420,425 L 105,425 Z" fill="#ECA3BF" opacity="0.7" />
                                </g>
                                <path d="M 98,408 L 235,332 Q 266,380 297,332 L 434,408 Q 426,423 405,423 L 127,423 Q 106,423 98,408 Z" fill="none" stroke="#681449" stroke-width="5.5" stroke-linejoin="round" />
                            </svg>

                            <div class="order-card-overlay">
                                <div class="order-header">
                                    <div class="order-id">
                                        <svg viewBox="0 0 16 16" fill="#1d4ed8">
                                            <path d="M2 2h12v12H2V2zm2 2v3h8V4H4zm0 5v3h8V9H4z"/>
                                        </svg>
                                        ${escapePaymentHtml(item.orderLabel)}
                                    </div>
                                    <div class="status-badge${isCompleted ? '' : ' status-badge-waiting'}">
                                        <span class="status-icon">${isCompleted ? '✓' : '⏳'}</span>
                                        Status: ${escapePaymentHtml(item.status || 'waiting')}
                                    </div>
                                </div>

                                <div class="blur-divider" aria-hidden="true"></div>

                                <div class="order-details">
                                    <div class="detail-row"><span class="detail-label">Customer Name:</span><span class="detail-value">${escapePaymentHtml(item.customer_name || '')}</span></div>
                                    <div class="detail-row"><span class="detail-label">Username:</span><span class="detail-value">${escapePaymentHtml(item.customer_username || '')}</span></div>
                                    <div class="detail-row"><span class="detail-label">Subject:</span><span class="detail-value">${escapePaymentHtml(item.subject || '')}</span></div>
                                    <div class="detail-row"><span class="detail-label">Quantity:</span><span class="detail-value">${escapePaymentHtml(item.quantity || '')}</span></div>
                                    <div class="detail-row"><span class="detail-label">Amount:</span><span class="detail-value">${escapePaymentHtml(item.amount || '')}</span></div>
                                    <div class="detail-row"><span class="detail-label">Delivery Address:</span><span class="detail-value">${escapePaymentHtml(item.delivery_address || '')}</span></div>
                                    <div class="detail-row"><span class="detail-label">Date:</span><span class="detail-value">${escapePaymentHtml(dateStr)}</span></div>
                                </div>

                                <div class="action-buttons">
                                    <button class="btn ${isProduct ? 'btn-product' : 'btn-product-inactive'}" type="button">
                                        <svg class="cart-icon" viewBox="0 0 24 24">
                                            <path d="M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zM1 2v2h2l3.6 7.59-1.35 2.45c-.16.28-.25.61-.25.96 0 1.1.9 2 2 2h12v-2H7.42c-.14 0-.25-.11-.25-.25l.03-.12.9-1.63h7.45c.75 0 1.41-.41 1.75-1.03l3.58-6.49A1.003 1.003 0 0 0 20 4H5.21l-.94-2H1zm16 16c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2z"/>
                                        </svg>
                                        Product
                                        ${isProduct ? tickSvg : ''}
                                    </button>
                                    <button class="btn ${!isProduct ? 'btn-service-active' : 'btn-service'}" type="button">
                                        <span>SERVICE</span>
                                        ${!isProduct ? tickSvg : ''}
                                    </button>
                                </div>
                            </div>

                            <button type="button" class="view-full-message-btn" onclick="window.open('https://www.haisuperhero.com', '_blank', 'noopener,noreferrer')" aria-label="View Full Message">
                                <span>View Full Message</span>
                                <svg viewBox="0 0 64 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                                    <path d="M4 20C12 7 22 3 32 3C43 3 53 10 60 20C52 33 42 37 32 37C21 37 11 30 4 20Z" stroke="#ff9100" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
                                    <circle cx="32" cy="20" r="8.5" stroke="#ff9100" stroke-width="4.8"/>
                                    <circle cx="32" cy="20" r="3.4" fill="#ff9100"/>
                                </svg>
                            </button>
                        </div>
                    </div>
                `;
            }).join('');
        }


        window.openPaymentFullMessageModal = function (idx) {
            const list = window.__infinityPaymentHistoryList || [];
            const item = list[idx];
            if (!item) return;
            const existing = document.getElementById('paymentFullMessageBackdrop');
            if (existing) existing.remove();
            const isCompleted = String(item.status || '').toLowerCase() === 'completed';
            const dateStr = item.created_at
                ? new Date(item.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
                : '-';
            const backdrop = document.createElement('div');
            backdrop.id = 'paymentFullMessageBackdrop';
            backdrop.className = 'booking-full-msg-backdrop';
            backdrop.onclick = function () { backdrop.remove(); };
            backdrop.innerHTML = `
                <div class="booking-full-msg-card" onclick="event.stopPropagation()">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">
                        <span style="color:#1d4ed8;font-weight:800;font-size:15px;">${escapePaymentHtml(item.orderLabel)}</span>
                        <span style="padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;border:1.5px solid ${isCompleted ? '#22c55e' : '#f59e0b'};background:${isCompleted ? '#dcfce7' : '#fff8db'};color:${isCompleted ? '#166534' : '#92400e'};">Status: ${escapePaymentHtml(item.status || 'waiting')}</span>
                    </div>
                    <hr style="border:none;height:1px;background:rgba(217,119,6,0.4);margin:8px 0 12px;" />
                    <div class="bfm-row"><strong>Type:</strong> ${item.kind === 'product' ? 'Product' : 'SERVICE'}</div>
                    <div class="bfm-row"><strong>Customer Name:</strong> ${escapePaymentHtml(item.customer_name || '-')}</div>
                    <div class="bfm-row"><strong>Username:</strong> ${escapePaymentHtml(item.customer_username || '-')}</div>
                    <div class="bfm-row"><strong>Subject / Items:</strong> ${escapePaymentHtml(item.subject || '-')}</div>
                    <div class="bfm-row"><strong>Quantity:</strong> ${escapePaymentHtml(item.quantity || '-')}</div>
                    <div class="bfm-row"><strong>Amount:</strong> ${escapePaymentHtml(item.amount || '-')}</div>
                    <div class="bfm-row"><strong>Delivery Address:</strong> ${escapePaymentHtml(item.delivery_address || '-')}</div>
                    <div class="bfm-row"><strong>Date:</strong> ${escapePaymentHtml(dateStr)}</div>
                    <div style="margin-top:14px;text-align:right;">
                        <button type="button" onclick="document.getElementById('paymentFullMessageBackdrop')?.remove()" style="background:#681449;color:#ffffff;border:none;border-radius:8px;padding:8px 18px;font-weight:700;font-size:13px;cursor:pointer;">Close</button>
                    </div>
                </div>
            `;
            document.body.appendChild(backdrop);
        };

        async function refreshAccountPaymentHistory() {
            try {
                let buyerUserId = '';
                try {
                    const ud = JSON.parse(localStorage.getItem('userData') || 'null');
                    if (ud?.profile?.id) buyerUserId = String(ud.profile.id).trim();
                } catch {}
                const qs = buyerUserId ? ('?buyer_user_id=' + encodeURIComponent(buyerUserId)) : '';
                const [prodRes, srvRes] = await Promise.all([
                    fetch('/api/orders' + qs, { credentials: 'include', cache: 'no-store' }),
                    fetch('/api/service-orders' + qs, { credentials: 'include', cache: 'no-store' })
                ]);
                const prodJson = await prodRes.json().catch(() => ({}));
                const srvJson = await srvRes.json().catch(() => ({}));
                const prodRows = Array.isArray(prodJson?.data) ? prodJson.data : [];
                const srvRows = Array.isArray(srvJson?.data) ? srvJson.data : [];
                const normalize = (r, kind) => {
                    const rawId = String(r.order_number || r.id || '').trim();
                    const shortId = rawId ? rawId.slice(0, 8).toUpperCase() : '0000';
                    const orderLabel = rawId.toUpperCase().startsWith('ORD-') ? ('Order #' + rawId) : ('Order #ORD-' + shortId);
                    const items = Array.isArray(r.items) ? r.items : [];
                    const subject = items.map(i => String(i?.title || i?.name || i?.subject || '').trim()).filter(Boolean).join(', ');
                    const qty = r.total_items != null ? r.total_items : items.reduce((s, i) => s + Math.max(1, Number(i?.quantity) || 1), 0);
                    return {
                        kind,
                        orderLabel,
                        status: String(r.status || 'waiting').trim() || 'waiting',
                        subject,
                        quantity: qty,
                        amount: r.total_amount != null && r.total_amount !== '' ? ('₹' + r.total_amount) : '₹0',
                        customer_name: r.customer_name || '',
                        customer_username: r.customer_username || '',
                        delivery_address: r.delivery_address || '',
                        payment_method: r.payment_method || '',
                        created_at: r.created_at || '',
                        createdMs: r.created_at ? (new Date(r.created_at).getTime() || 0) : 0
                    };
                };
                const merged = [
                    ...prodRows.map(r => normalize(r, 'product')),
                    ...srvRows.map(r => normalize(r, 'service'))
                ].sort((a, b) => b.createdMs - a.createdMs);
                renderAccountPaymentHistory(merged);
            } catch {}
        }

        function notifyBookingsAndPaymentsUpdated() {
            void refreshAccountPaymentHistory();
            try { localStorage.setItem('infinity_bookings_updated_at', String(Date.now())); } catch {}
            try {
                document.querySelectorAll('iframe').forEach(frame => {
                    try { frame.contentWindow?.postMessage({ type: 'INFINITY_BOOKINGS_UPDATED' }, '*'); } catch {}
                });
            } catch {}
        }

        function openAccountPaymentHistoryPage() {
            closeAllAppOverlaysForFooter();
            setHomeFeedFloatingActionsVisible(false);
            const overlay = document.getElementById('accountPaymentHistoryOverlay');
            if (!overlay) return;
            overlay.style.display = 'flex';
            overlay.scrollTop = 0;
            const footer = document.querySelector('.fixed-footer');
            if (footer) footer.style.display = 'flex';
            window.scrollTo(0, 0);
            void refreshAccountPaymentHistory();
        }

        function closeAccountPaymentHistoryPage() {
            const overlay = document.getElementById('accountPaymentHistoryOverlay');
            if (overlay) overlay.style.display = 'none';
        }

        
        // Device / Browser Back Button -> Always return to Landing Home Page
        (function setupInfinityBackToHomeHandler() {
            if (typeof window === 'undefined' || window.__infinityPopstateWired) return;
            window.__infinityPopstateWired = true;
            try {
                if (!window.history.state || !window.history.state.__infinityRoot) {
                    window.history.replaceState({ __infinityRoot: true }, '', window.location.href);
                    window.history.pushState({ __infinityActive: true }, '', window.location.href);
                }
            } catch {}

            window.addEventListener('popstate', function () {
                try {
                    if (typeof closeAllAppOverlaysForFooter === 'function') {
                        closeAllAppOverlaysForFooter();
                    }
                    const workerOv = document.getElementById('workerProfileOverlay');
                    if (workerOv) workerOv.style.display = 'none';
                    const compOv = document.getElementById('companyStartupOverlay');
                    if (compOv && typeof navigator !== 'undefined' && navigator.onLine !== false) {
                        compOv.style.display = 'none';
                    }
                    if (typeof openInitialStartupView === 'function') {
                        openInitialStartupView();
                    }
                    const homeFooterBtn = document.querySelectorAll('.fixed-footer .footer-item')[2];
                    if (typeof filterFeed === 'function') {
                        filterFeed('all', homeFooterBtn);
                    }
                    window.scrollTo(0, 0);
                } catch {}
                try {
                    window.history.pushState({ __infinityActive: true }, '', window.location.pathname + window.location.search);
                } catch {}
            });
        })();

        window.openAccountPaymentHistoryPage = openAccountPaymentHistoryPage;
        window.closeAccountPaymentHistoryPage = closeAccountPaymentHistoryPage;

        function openMarketQueryContactModal(type, title) {
            const modal = document.getElementById('marketQueryContactModal');
            const topicEl = document.getElementById('marketQueryTopicLabel');
            const adminEl = document.getElementById('marketQueryAdminLabel');
            const callLink = document.getElementById('marketQueryCallLink');
            const mailLink = document.getElementById('marketQueryMailLink');
            const waLink = document.getElementById('marketQueryWhatsappLink');

            const labelMap = {
                ads: 'Ads',
                marketing: 'Marketing',
                freelancing: 'Freelancing'
            };
            const key = String(type || '').toLowerCase();
            const label = labelMap[key] || String(title || 'Admin').trim() || 'Admin';

            if (topicEl) topicEl.textContent = label;
            if (adminEl) adminEl.textContent = label;

            const phone = (typeof DEFAULT_INFINITY_CONTACT !== 'undefined' && DEFAULT_INFINITY_CONTACT.phone) ? DEFAULT_INFINITY_CONTACT.phone : '9963935878';
            const email = (typeof DEFAULT_INFINITY_CONTACT !== 'undefined' && DEFAULT_INFINITY_CONTACT.email) ? DEFAULT_INFINITY_CONTACT.email : 'universalcompanyteam@gmail.com';
            const queryMsg = `Regarding ${label} queries`;

            if (callLink) callLink.href = 'tel:' + phone.replace(/\s+/g, '');
            if (mailLink) mailLink.href = `mailto:${email}?subject=${encodeURIComponent(queryMsg)}`;
            if (waLink) {
                const rawDigits = phone.replace(/[^0-9]/g, '');
                const digits = rawDigits.length === 10 ? ('91' + rawDigits) : rawDigits;
                waLink.href = `https://wa.me/${digits}?text=${encodeURIComponent(queryMsg)}`;
            }

            if (modal) modal.style.display = 'flex';
        }

        function closeMarketQueryContactModal() {
            const modal = document.getElementById('marketQueryContactModal');
            if (modal) modal.style.display = 'none';
        }

        window.openMarketQueryContactModal = openMarketQueryContactModal;
        window.closeMarketQueryContactModal = closeMarketQueryContactModal;

        function openMarketCategory(type, title, paymentsUnlocked) {
            if (type === 'to-let' || type === 'free') {
                if (typeof window.openViewOnlyImagesPage === 'function') {
                    void window.openViewOnlyImagesPage(type, title || type.toUpperCase());
                    return;
                }
            }
            if (type === 'ads' || type === 'marketing' || type === 'freelancing') {
                openMarketQueryContactModal(type, title);
                return;
            }
            if (type === 'payments') {
                openAccountPaymentHistoryPage();
                return;
            }
            setHomeFeedFloatingActionsVisible(false);
            const socialPage = document.getElementById('socialMediaPage');
            const feed = document.getElementById('socialFeed');
            const categoryHeader = document.getElementById('spaceCategoryHeader');

            const spOpenEl = document.getElementById('studentProfilePage');
            const openedFromStudentInfo = Boolean(
                (spOpenEl && spOpenEl.style.display !== 'none') ||
                activeView === 'student' ||
                activeView === 'student-readonly'
            );
            activeView = 'home';
            isMarketOpen = false;
            isJobsOpen = false;
            lastMatrixSource = openedFromStudentInfo ? 'student-info' : 'market';
            document.getElementById('marketMatrixPage').style.display = 'none';
            const jp = document.getElementById('jobsMatrixPage');
            if (jp) jp.style.display = 'none';
            const backBtn = categoryHeader ? categoryHeader.querySelector('button') : null;
            if (backBtn) backBtn.innerHTML = openedFromStudentInfo ? '<i class="fa-solid fa-arrow-left"></i> INFO' : '<i class="fa-solid fa-arrow-left"></i> JOBS';
            document.getElementById('userProfilePage').style.display = 'none';
            const _spClose = document.getElementById('studentProfilePage'); if (_spClose) _spClose.style.display = 'none';
            (document.getElementById('personalProfilePage') || { style: {} }).style.display = 'none';
            socialPage.style.display = 'flex';
            document.getElementById('mainHeader').classList.add('hidden');
            categoryHeader.style.display = 'flex';
            if (typeof window.syncPinnedWelcomeVisibility === 'function') window.syncPinnedWelcomeVisibility();
            document.getElementById('spaceCategoryTitle').textContent = title;
            feed.classList.remove('matrix-grid');

            const posts = [...feed.querySelectorAll('.social-post-card')];
            posts.forEach(post => {
                post.style.display = postCardMatchesType(post, type) ? 'flex' : 'none';
            });

            let emptyMessage = document.getElementById('spaceCategoryEmpty');
            if (!emptyMessage) {
                emptyMessage = document.createElement('p');
                emptyMessage.id = 'spaceCategoryEmpty';
                emptyMessage.style.cssText = 'padding:24px 16px;color:#aaa;text-align:center;';
                feed.after(emptyMessage);
            }
            emptyMessage.textContent = posts.some(post => postCardMatchesType(post, type)) ? '' : `No ${title.toLowerCase()} posts yet.`;
            emptyMessage.style.display = posts.some(post => postCardMatchesType(post, type)) ? 'none' : 'block';
            feed.style.display = 'flex';
            document.querySelector('.fixed-footer').style.display = 'flex';
            window.scrollTo(0, 0);
        }


        window.openSupportivesFeed = async function () {
            const _scAdd = document.getElementById('spaceCategoryAddBtn'); if (_scAdd) _scAdd.style.display = 'none';
            setHomeFeedFloatingActionsVisible(false);
            const socialPage = document.getElementById('socialMediaPage');
            const feed = document.getElementById('socialFeed');
            const categoryHeader = document.getElementById('spaceCategoryHeader');
            const backBtn = categoryHeader ? categoryHeader.querySelector('button') : null;

            activeView = 'home';
            isMarketOpen = false;
            isJobsOpen = false;
            lastMatrixSource = 'jobs';
            document.getElementById('marketMatrixPage').style.display = 'none';
            const jp = document.getElementById('jobsMatrixPage');
            if (jp) jp.style.display = 'none';
            document.getElementById('userProfilePage').style.display = 'none';
            const _spClose = document.getElementById('studentProfilePage'); if (_spClose) _spClose.style.display = 'none';
            (document.getElementById('personalProfilePage') || { style: {} }).style.display = 'none';
            socialPage.style.display = 'flex';
            document.getElementById('mainHeader').classList.add('hidden');
            categoryHeader.style.display = 'flex';
            if (typeof window.syncPinnedWelcomeVisibility === 'function') window.syncPinnedWelcomeVisibility();
            if (backBtn) backBtn.innerHTML = '<i class="fa-solid fa-arrow-left"></i> SPACE';
            document.getElementById('spaceCategoryTitle').textContent = 'SUPPORTIVES';
            feed.classList.remove('matrix-grid');

            const identity = typeof getActiveAccountIdentity === 'function' ? getActiveAccountIdentity() : null;
            const viewerId = identity?.id || (typeof getCurrentViewerUserId === 'function' ? getCurrentViewerUserId() : '') || '';

            const supportedTargets = new Set();
            const supportedOwnerIds = new Set();
            const supportedHandles = new Set();

            try {
                const [supRes, netRes] = await Promise.all([
                    fetch('/api/support' + (viewerId ? ('?viewer_id=' + encodeURIComponent(viewerId)) : ''), { credentials: 'include', cache: 'no-store' }),
                    fetch('/api/networks?all=true' + (viewerId ? ('&viewer_id=' + encodeURIComponent(viewerId)) : ''), { credentials: 'include', cache: 'no-store' })
                ]);
                if (supRes.ok) {
                    const supJson = await supRes.json();
                    const arr = supJson?.data?.supported_targets || [];
                    arr.forEach(t => {
                        const raw = String(t || '').trim().toLowerCase();
                        if (!raw) return;
                        supportedTargets.add(raw);
                        const stripped = raw.replace(/^(user:|business:|creator:|@)+/, '').trim();
                        if (stripped) {
                            supportedHandles.add(stripped);
                            supportedHandles.add('∞' + stripped);
                            supportedHandles.add('@' + stripped);
                        }
                    });
                }
                if (netRes.ok) {
                    const netJson = await netRes.json();
                    const nets = Array.isArray(netJson?.data) ? netJson.data : [];
                    nets.filter(n => n && n.is_supported).forEach(n => {
                        if (n.owner_id) supportedOwnerIds.add(String(n.owner_id));
                        const u = String(n.username || '').trim().toLowerCase().replace(/^(?:♾️|♾|∞|@)+/u, '');
                        if (u) {
                            supportedHandles.add(u);
                            supportedHandles.add('∞' + u);
                            supportedHandles.add('@' + u);
                        }
                        const nm = String(n.name || '').trim().toLowerCase();
                        if (nm) supportedHandles.add(nm);
                    });
                }
            } catch {}

            const posts = [...feed.querySelectorAll('.social-post-card')];
            let shownCount = 0;
            posts.forEach(post => {
                const authorId = String(post.dataset.authorId || post.dataset.userId || '').trim();
                const authorUsername = String(post.dataset.authorUsername || '').trim().toLowerCase().replace(/^@+/, '');
                const authorTitle = String(post.querySelector('.post-author-info h4')?.textContent || '').trim().toLowerCase().replace(/^@+/, '');
                const supportBtn = post.querySelector('button[onclick*="toggleSupport"], .support-btn');
                const btnText = String(supportBtn?.textContent || '').trim().toLowerCase();
                const btnTarget = String(supportBtn?.dataset?.supportTarget || '').trim().toLowerCase();
                const isBtnSupporting = Boolean(supportBtn && (supportBtn.classList.contains('supporting') || btnText.includes('supporting')));

                const match =
                    isBtnSupporting ||
                    (authorId && supportedOwnerIds.has(authorId)) ||
                    (authorUsername && supportedHandles.has(authorUsername)) ||
                    (authorTitle && supportedHandles.has(authorTitle)) ||
                    (btnTarget && supportedTargets.has(btnTarget));

                post.style.display = match ? 'flex' : 'none';
                if (match) shownCount += 1;
            });

            let emptyMessage = document.getElementById('spaceCategoryEmpty');
            if (!emptyMessage) {
                emptyMessage = document.createElement('p');
                emptyMessage.id = 'spaceCategoryEmpty';
                emptyMessage.style.cssText = 'padding:24px 16px;color:#aaa;text-align:center;';
                feed.after(emptyMessage);
            }
            emptyMessage.textContent = shownCount > 0 ? '' : 'No posts from supporting accounts yet.';
            emptyMessage.style.display = shownCount > 0 ? 'none' : 'block';
            feed.style.display = 'flex';
            document.querySelector('.fixed-footer').style.display = 'flex';
            window.scrollTo(0, 0);
        };


        function getPostLikeCountForTrending(post) {
            const likeCountEl = post.querySelector('.action-group-left .action-btn .action-count, .post-actions .action-btn .action-count');
            return parseActionCount(likeCountEl?.textContent || '0');
        }

        function getPostTimestampForTrending(post) {
            if (post.dataset.createdAt) {
                const t = Date.parse(post.dataset.createdAt);
                if (!Number.isNaN(t)) return t;
            }
            const dateText = String(post.querySelector('.post-author-info span:last-child')?.textContent || '').replace(/[•·]/g, ' ').trim();
            if (dateText) {
                const parsed = Date.parse(dateText);
                if (!Number.isNaN(parsed)) return parsed;
            }
            return 0;
        }

        function restoreFeedOriginalOrder(feed) {
            if (!feed) return;
            const posts = [...feed.querySelectorAll('.social-post-card')];
            if (!posts.some(p => p.dataset.origOrder !== undefined)) return;
            posts.sort((a, b) => Number(a.dataset.origOrder || 0) - Number(b.dataset.origOrder || 0));
            posts.forEach(p => feed.appendChild(p));
        }

        window.openTrendingFeed = function () {
            setHomeFeedFloatingActionsVisible(false);
            const socialPage = document.getElementById('socialMediaPage');
            const feed = document.getElementById('socialFeed');
            const categoryHeader = document.getElementById('spaceCategoryHeader');
            const backBtn = categoryHeader ? categoryHeader.querySelector('button') : null;

            activeView = 'home';
            isMarketOpen = false;
            isJobsOpen = false;
            lastMatrixSource = 'jobs';
            document.getElementById('marketMatrixPage').style.display = 'none';
            const jp = document.getElementById('jobsMatrixPage');
            if (jp) jp.style.display = 'none';
            document.getElementById('userProfilePage').style.display = 'none';
            const _spClose = document.getElementById('studentProfilePage'); if (_spClose) _spClose.style.display = 'none';
            (document.getElementById('personalProfilePage') || { style: {} }).style.display = 'none';
            socialPage.style.display = 'flex';
            document.getElementById('mainHeader').classList.add('hidden');
            categoryHeader.style.display = 'flex';
            if (typeof window.syncPinnedWelcomeVisibility === 'function') window.syncPinnedWelcomeVisibility();
            if (backBtn) backBtn.innerHTML = '<i class="fa-solid fa-arrow-left"></i> SPACE';
            document.getElementById('spaceCategoryTitle').textContent = 'TRENDING';
            feed.classList.remove('matrix-grid');

            const posts = [...feed.querySelectorAll('.social-post-card')];
            posts.forEach((post, idx) => {
                if (post.dataset.origOrder === undefined) {
                    post.dataset.origOrder = String(idx);
                }
                post.style.display = 'flex';
            });

            posts.sort((a, b) => {
                const likesDiff = getPostLikeCountForTrending(b) - getPostLikeCountForTrending(a);
                if (likesDiff !== 0) return likesDiff;
                return getPostTimestampForTrending(b) - getPostTimestampForTrending(a);
            });

            posts.forEach(post => feed.appendChild(post));

            const emptyMessage = document.getElementById('spaceCategoryEmpty');
            if (emptyMessage) {
                emptyMessage.textContent = posts.length > 0 ? '' : 'No posts yet.';
                emptyMessage.style.display = posts.length > 0 ? 'none' : 'block';
            }

            feed.style.display = 'flex';
            document.querySelector('.fixed-footer').style.display = 'flex';
            window.scrollTo(0, 0);
        };

        function returnToSpaceCategories() {
            setHomeFeedFloatingActionsVisible(false);
            document.getElementById('spaceCategoryHeader').style.display = 'none';
            document.getElementById('spaceCategoryEmpty')?.remove();
            document.getElementById('socialMediaPage').style.display = 'none';
            if (lastMatrixSource === 'student-info') {
                document.getElementById('marketMatrixPage').style.display = 'none';
                const jp = document.getElementById('jobsMatrixPage');
                if (jp) jp.style.display = 'none';
                isMarketOpen = false;
                isJobsOpen = false;
                const sp = document.getElementById('studentProfilePage');
                if (sp) {
                    sp.style.display = 'flex';
                    activeView = sp.dataset?.readonly === 'true' ? 'student-readonly' : 'student';
                }
            } else if (lastMatrixSource === 'jobs') {
                document.getElementById('marketMatrixPage').style.display = 'none';
                const jp = document.getElementById('jobsMatrixPage');
                if (jp) jp.style.display = 'flex';
                isMarketOpen = false;
                isJobsOpen = true;
            } else {
                const jp = document.getElementById('jobsMatrixPage');
                if (jp) jp.style.display = 'none';
                document.getElementById('marketMatrixPage').style.display = 'flex';
                isMarketOpen = true;
                isJobsOpen = false;
            }
            document.getElementById('mainHeader').classList.add('hidden');
            const _sf = document.getElementById('socialFeed');
            restoreFeedOriginalOrder(_sf);
            _sf.querySelectorAll('.social-post-card').forEach(post => post.style.display = 'flex');
            document.querySelector('.fixed-footer').style.display = 'flex';
            window.scrollTo(0, 0);
        }

        // ── PROFILE FEED EMPTY STATE HELPER ──
        window.openPostCreatorForType = function (type) {
            if (typeof openPostCreatorModal === 'function') {
                openPostCreatorModal();
            }
            const t = String(type || 'all').toLowerCase().trim();
            const sel = document.getElementById('newPostType');
            if (sel) {
                const mapped = (t === 'image' || t === 'video' || t === 'audio' || t === 'file') ? t : 'text';
                sel.value = mapped;
                if (typeof window.toggleNewPostMediaInputs === 'function') {
                    window.toggleNewPostMediaInputs();
                }
            }
        };

        window.getActiveProfileFeedTab = function (containerSelector) {
            const activeBtn = document.querySelector(containerSelector + ' .profile-tab-btn.active');
            const oc = activeBtn ? String(activeBtn.getAttribute('onclick') || '') : '';
            const m = oc.match(/['"](all|image|video|audio|file)['"]/i);
            return m ? m[1].toLowerCase() : 'all';
        };

        window.syncProfileFeedEmptyState = function (feedOrId, tabType, isReadOnly) {
            const feedEl = typeof feedOrId === 'string' ? document.getElementById(feedOrId) : feedOrId;
            if (!feedEl) return;
            if (typeof window.pruneDemoPostCardsIfPublished === 'function') {
                window.pruneDemoPostCardsIfPublished(feedEl);
            }
            const feedId = feedEl.id || 'profileFeed';
            const type = String(tabType || 'all').toLowerCase().trim() || 'all';

            const cards = Array.from(feedEl.querySelectorAll('.social-post-card'));
            const visibleCount = cards.filter(c => c.style.display !== 'none').length;

            let emptyEl = document.querySelector('.profile-feed-empty-state[data-empty-for="' + feedId + '"]');
            if (visibleCount > 0) {
                if (emptyEl) emptyEl.style.display = 'none';
                feedEl.style.removeProperty('display');
                return;
            }

            if (!emptyEl) {
                emptyEl = document.createElement('div');
                emptyEl.className = 'profile-feed-empty-state';
                emptyEl.dataset.emptyFor = feedId;
                feedEl.after(emptyEl);
            }

            const copyMap = {
                all: {
                    icon: 'fa-solid fa-border-all',
                    title: 'No posts yet',
                    ownSub: 'Publish your first post',
                    roSub: 'No posts published yet.',
                    btn: 'Publish Post'
                },
                image: {
                    icon: 'fa-regular fa-images',
                    title: 'No image posts yet',
                    ownSub: 'Publish your first image post',
                    roSub: 'No image posts published yet.',
                    btn: 'Publish Image Post'
                },
                video: {
                    icon: 'fa-solid fa-video',
                    title: 'No video posts yet',
                    ownSub: 'Publish your first video post',
                    roSub: 'No video posts published yet.',
                    btn: 'Publish Video Post'
                },
                audio: {
                    icon: 'fa-solid fa-music',
                    title: 'No audio posts yet',
                    ownSub: 'Publish your first audio post',
                    roSub: 'No audio posts published yet.',
                    btn: 'Publish Audio Post'
                },
                file: {
                    icon: 'fa-regular fa-file-lines',
                    title: 'No file posts yet',
                    ownSub: 'Publish your first file post',
                    roSub: 'No file posts published yet.',
                    btn: 'Publish File Post'
                }
            };
            const cfg = copyMap[type] || copyMap.all;

            feedEl.style.setProperty('display', 'none', 'important');
            emptyEl.style.display = 'flex';
            emptyEl.innerHTML =
                '<div class="profile-feed-empty-icon"><i class="' + cfg.icon + '"></i></div>' +
                '<h3 class="profile-feed-empty-title">' + cfg.title + '</h3>' +
                '<p class="profile-feed-empty-subtitle">' + (isReadOnly ? cfg.roSub : cfg.ownSub) + '</p>' +
                (isReadOnly
                    ? ''
                    : '<button type="button" class="profile-feed-empty-btn" onclick="window.openPostCreatorForType(\'' + type + '\')">' + cfg.btn + '</button>');
        };

        // ── USER PROFILE TAB FILTERING ──
        function filterUserTab(type, element) {
            document.querySelectorAll('#userFeedSection .profile-tab-btn').forEach(btn => btn.classList.remove('active'));
            if (element) element.classList.add('active');

            const userFeed = document.getElementById('userFeed');
            if (!userFeed) return;

            const posts = userFeed.querySelectorAll('.social-post-card');

            if (type !== 'all') {
                userFeed.classList.add('matrix-grid');
            } else {
                userFeed.classList.remove('matrix-grid');
            }

            posts.forEach(post => {
                if (type === 'all' || postCardMatchesType(post, type)) {
                    post.style.display = 'flex';
                } else {
                    post.style.display = 'none';
                }
            });

            bindMatrixClickHandlers(userFeed);
            if (typeof window.syncProfileFeedEmptyState === 'function') {
                window.syncProfileFeedEmptyState(userFeed, type, false);
            }
        }



        // ── TOGGLE MEDIA VIEW BETWEEN MATRIX GRID AND ORIGINAL CARDS ──
        function showOriginalMediaCards(mediaType) {
            let activeFeed;
            if (activeView === 'user') {
                activeFeed = document.getElementById('userFeed');

            } else {
                activeFeed = document.getElementById('socialFeed');
            }

            if (!activeFeed) return;

            activeFeed.querySelectorAll('.social-post-card').forEach(post => {
                if (postCardMatchesType(post, mediaType)) {
                    post.style.display = 'flex';
                } else {
                    post.style.display = 'none';
                }
            });

            if (activeFeed.classList.contains('matrix-grid')) {
                activeFeed.classList.remove('matrix-grid');
            } else {
                activeFeed.classList.add('matrix-grid');
            }

            bindMatrixClickHandlers(activeFeed);
        }

        function toggleUserPageFromMarket() {
            isMarketOpen = false;
            isJobsOpen = false;
            document.getElementById('marketMatrixPage').style.display = 'none';
            const _jp = document.getElementById('jobsMatrixPage'); if (_jp) _jp.style.display = 'none';
            document.getElementById('socialMediaPage').style.display = 'flex';
            toggleUserPage();
        }

        let currentMediaIndex = 0;
        let mediaListItems = [];
        let touchStartY = 0;

        function openFullScreenViewer(clickedCard) {
            let activeFeed = clickedCard.closest('.social-feed');
            if (!activeFeed && activeView === 'user') {
                activeFeed = document.getElementById('userFeed');

            } else if (!activeFeed) {
                activeFeed = document.getElementById('socialFeed');
            }

            if (!activeFeed) return;

            mediaListItems = Array.from(activeFeed.querySelectorAll('.social-post-card')).filter(card => {
                if (card.style.display === 'none') return false;
                if (window.getComputedStyle(card).display === 'none') return false;
                return Boolean(card.querySelector('.post-media-container img, .post-media-container video, .post-media-container iframe'));
            });
            currentMediaIndex = mediaListItems.indexOf(clickedCard);

            if (currentMediaIndex < 0 && mediaListItems.length > 0) {
                currentMediaIndex = 0;
            }
            if (mediaListItems.length === 0) return;

            renderFullScreenMedia();

            const viewer = document.getElementById('fullScreenViewer');
            viewer.style.display = 'flex';
            viewer.style.touchAction = 'none';
            viewer.ontouchstart = null;
            viewer.ontouchend = null;
            document.body.style.overflow = 'hidden';
        }

        function updateFullScreenNavButtons() {
            const prevBtn = document.getElementById('fullScreenPrevBtn');
            const nextBtn = document.getElementById('fullScreenNextBtn');
            if (prevBtn) {
                const atStart = currentMediaIndex <= 0;
                prevBtn.disabled = atStart;
                prevBtn.style.opacity = atStart ? '0.45' : '1';
                prevBtn.style.cursor = atStart ? 'not-allowed' : 'pointer';
            }
            if (nextBtn) {
                const atEnd = currentMediaIndex >= mediaListItems.length - 1;
                nextBtn.disabled = atEnd;
                nextBtn.style.opacity = atEnd ? '0.45' : '1';
                nextBtn.style.cursor = atEnd ? 'not-allowed' : 'pointer';
            }
            const bookDlBtn = document.getElementById('fullScreenBookDownloadBtn');
            if (bookDlBtn) bookDlBtn.style.display = 'none';
            const selectBtn = document.getElementById('fullScreenSelectBtn');
            if (selectBtn) {
                const activeCard = mediaListItems[currentMediaIndex];
                const frame = activeCard?.querySelector('.product-feed-rainbow-frame');
                if (frame) {
                    const isSvc = frame.dataset.cardKind === 'service';
                    selectBtn.textContent = isSvc ? 'Get in' : 'Order';
                    selectBtn.style.display = 'inline-flex';
                } else {
                    selectBtn.style.display = 'none';
                }
            }
        }

        function selectCatalogItemFromFullScreen() {
            const card = mediaListItems[currentMediaIndex];
            if (!card) return;
            const frame = card.querySelector('.product-feed-rainbow-frame');
            const feedEl = card.closest('#productHubFeed, #serviceHubFeed');
            closeFullScreenViewer();
            if (feedEl && feedEl.classList.contains('matrix-grid') && typeof window.toggleHubMatrixView === 'function') {
                window.toggleHubMatrixView(feedEl.id === 'serviceHubFeed' ? 'service' : 'product');
            }
            if (frame) {
                if (card.closest('#productHubFeed, #serviceHubFeed, #businessAllItemsProductFeed, #businessAllItemsServiceFeed')) {
                    const isSvc = frame.dataset.cardKind === 'service';
                    const key = getFeedProductCartKey(card, frame);
                    const targetState = isSvc ? serviceCartState : productCartState;
                    const currentQty = Number(targetState[key]?.quantity || 0) || 0;
                    upsertFeedProductIntoCart(card, frame, Math.max(1, currentQty));
                    setTimeout(() => {
                        try { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch {}
                    }, 50);
                } else {
                    const orderBtn = frame.querySelector('.product-feed-order-btn');
                    if (orderBtn && typeof orderProductFromFeedCard === 'function') {
                        orderProductFromFeedCard(orderBtn);
                    }
                }
            }
        }
        window.selectCatalogItemFromFullScreen = selectCatalogItemFromFullScreen;

        function nextMediaItem() {
            if (currentMediaIndex < mediaListItems.length - 1) {
                currentMediaIndex++;
                renderFullScreenMedia();
            }
        }

        function prevMediaItem() {
            if (currentMediaIndex > 0) {
                currentMediaIndex--;
                renderFullScreenMedia();
            }
        }

        function renderFullScreenMedia() {
            const container = document.getElementById('fullScreenContent');
            if (!container || mediaListItems.length === 0 || currentMediaIndex < 0) return;

            const prevVid = container.querySelector('video');
            if (prevVid) { try { prevVid.pause(); } catch {} }

            const card = mediaListItems[currentMediaIndex];
            renderFullScreenActionRail(card);
            updateFullScreenNavButtons();
            const bookDlBtn = document.getElementById('fullScreenBookDownloadBtn');
            if (bookDlBtn) {
                const isLibBook = Boolean(
                    card &&
                    card.classList.contains('voi-image-card') &&
                    card.dataset.voiCategory === 'library' &&
                    card.dataset.voiFileUrl
                );
                bookDlBtn.style.display = isLibBook ? 'inline-flex' : 'none';
            }

            const mediaScope = card.querySelector('.post-media-container') || card;
            const img = mediaScope.querySelector('img');
            const video = mediaScope.querySelector('video');
            const iframe = mediaScope.querySelector('iframe');
            const preferVideo = String(card.dataset.type || '').toLowerCase() === 'video' || Boolean(video || iframe);

            container.innerHTML = '';

            if (preferVideo && video) {
                const newVideo = document.createElement('video');
                const source = video.querySelector('source');
                newVideo.src = source ? source.src : video.src;
                newVideo.controls = true;
                newVideo.autoplay = true;
                newVideo.playsInline = true;
                newVideo.style.cssText = 'width: 100%; height: 100%; object-fit: contain;';
                container.appendChild(newVideo);
            } else if (preferVideo && iframe) {
                const newIframe = document.createElement('iframe');
                newIframe.src = iframe.src;
                newIframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
                newIframe.allowFullscreen = true;
                newIframe.style.cssText = 'width: 100%; max-width: 900px; aspect-ratio: 16/9; border: 0;';
                container.appendChild(newIframe);
            } else if (img) {
                const newImg = document.createElement('img');
                newImg.src = img.src;
                newImg.style.cssText = 'width: 100%; height: 100%; object-fit: contain;';
                container.appendChild(newImg);
            }
        }

        function renderFullScreenActionRail(post) {
            const rail = document.getElementById('fullScreenActionRail');
            rail.replaceChildren();
            if (!post) return;

            const sourceButtons = post.querySelectorAll('.post-actions .action-group-left .action-btn');
            sourceButtons.forEach(sourceButton => {
                const floatingButton = sourceButton.cloneNode(true);
                floatingButton.removeAttribute('onclick');
                floatingButton.setAttribute('aria-label', sourceButton.getAttribute('aria-label') ||
                    sourceButton.querySelector('i')?.className || sourceButton.querySelector('svg')?.getAttribute('data-icon') ||
                    sourceButton.textContent.trim() || 'Post action');
                floatingButton.addEventListener('click', event => {
                    event.preventDefault();
                    event.stopPropagation();
                    sourceButton.click();
                    requestAnimationFrame(() => {
                        if (mediaListItems[currentMediaIndex] === post) renderFullScreenActionRail(post);
                    });
                });
                rail.appendChild(floatingButton);
            });

            rail.ontouchstart = event => event.stopPropagation();
            rail.ontouchend = event => event.stopPropagation();
        }

        function closeFullScreenViewer() {
            const viewer = document.getElementById('fullScreenViewer');
            const content = document.getElementById('fullScreenContent');
            const vid = content?.querySelector('video');
            if (vid) { try { vid.pause(); } catch {} }
            viewer.style.display = 'none';
            if (content) content.innerHTML = '';
            document.getElementById('fullScreenActionRail')?.replaceChildren();
            document.body.style.overflow = '';
        }

        window.openFullScreenViewer = openFullScreenViewer;
        window.nextMediaItem = nextMediaItem;
        window.prevMediaItem = prevMediaItem;
        window.closeFullScreenViewer = closeFullScreenViewer;



        function filterJobsFeed(element) {
            setHomeFeedFloatingActionsVisible(false);
            if (document.getElementById('spaceCategoryHeader').style.display !== 'none') {
                document.getElementById('spaceCategoryHeader').style.display = 'none';
                document.getElementById('spaceCategoryEmpty')?.remove();
                document.getElementById('mainHeader').classList.remove('hidden');
                document.getElementById('marketMatrixPage').style.display = 'none';
                const jp = document.getElementById('jobsMatrixPage');
                if (jp) jp.style.display = 'none';
                isMarketOpen = false;
                isJobsOpen = false;
            }

            document.querySelectorAll('.footer-item').forEach(item => item.classList.remove('active'));
            if (element) element.classList.add('active');

            // Close profile containers if open
            document.getElementById('userProfilePage').style.display = 'none';
            const _spClose = document.getElementById('studentProfilePage'); if (_spClose) _spClose.style.display = 'none';
            (document.getElementById('personalProfilePage') || { style: {} }).style.display = 'none';
            document.getElementById('socialFeed').style.display = 'flex';

            // Hide header change-view icons since jobs are shown as direct posts
            document.getElementById('imageHeaderIcon').style.display = 'none';
            document.getElementById('videoHeaderIcon').style.display = 'none';

            let activeFeedSelector = '#socialFeed';
            if (activeView === 'user') {
                activeFeedSelector = '#userFeed';

            }

            const feedContainer = document.querySelector(activeFeedSelector);
            if (!feedContainer) return;

            // REMOVE matrix-grid class so it stays as original full cards
            feedContainer.classList.remove('matrix-grid');

            const posts = feedContainer.querySelectorAll('.social-post-card');
            posts.forEach(post => {
                if (postCardMatchesType(post, 'job')) {
                    post.style.display = 'flex';
                } else {
                    post.style.display = 'none';
                }
            });

            window.scrollTo({
                top: 0,
                behavior: 'smooth'
            });
        }

        // Open & Close Modal Handlers
        let editingSocialPostCard = null;

        window.isInfinityUserAuthenticated = function () {
            try {
                const raw = localStorage.getItem('userData');
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed && parsed.profile && parsed.profile.id) return true;
                }
                const sessions = JSON.parse(localStorage.getItem('infinityAccountSessions') || '{}');
                if (sessions && Object.values(sessions).some(s => s && s.profile && s.profile.id)) return true;
            } catch {}
            return false;
        };

        window.requireInfinityAuthForPost = function () {
            if (window.isInfinityUserAuthenticated()) return true;
            window.location.href = '/login?type=personal&register=true';
            return false;
        };

        window.populatePostAuthorSelector = function () {
            const authorInput = document.getElementById('newPostAuthor');
            const authorSelect = document.getElementById('newPostAuthorSelect');
            if (!authorInput || !authorSelect) return;

            let sessions = {};
            try {
                sessions = JSON.parse(localStorage.getItem('infinityAccountSessions') || '{}') || {};
            } catch {}

            let activeUserData = null;
            try {
                activeUserData = JSON.parse(localStorage.getItem('userData') || 'null');
            } catch {}

            if (activeUserData && activeUserData.profile) {
                const activeType = activeUserData.profile.account_type || 'personal';
                if (!sessions[activeType]) sessions[activeType] = activeUserData;
            }

            const roleLabels = { personal: 'User', student: 'Student', creator: 'Work', business: 'Business', government: 'Government' };
            const formatUser = (raw) => {
                const cleaned = String(raw || '').trim().replace(/^(?:♾️|♾|∞|@)+/u, '');
                return cleaned ? '∞' + cleaned : '';
            };

            const entries = ['personal', 'student', 'creator', 'business', 'government']
                .filter(t => sessions[t] && sessions[t].profile)
                .map(t => {
                    const p = sessions[t].profile;
                    const uname = formatUser(p.username) || p.display_name || roleLabels[t];
                    return { type: t, username: uname, label: `${uname} (${roleLabels[t]})` };
                });

            const currentType = activeUserData?.profile?.account_type || entries[0]?.type || 'personal';

            if (entries.length > 1) {
                authorSelect.replaceChildren();
                entries.forEach(item => {
                    const opt = document.createElement('option');
                    opt.value = item.type;
                    opt.dataset.username = item.username;
                    opt.textContent = item.label;
                    if (item.type === currentType) opt.selected = true;
                    authorSelect.appendChild(opt);
                });
                const selectedOpt = authorSelect.options[authorSelect.selectedIndex];
                authorInput.value = selectedOpt?.dataset.username || entries[0].username;
                authorInput.style.display = 'none';
                authorSelect.style.display = 'block';
                if (!authorSelect.dataset.bound) {
                    authorSelect.dataset.bound = 'true';
                    authorSelect.addEventListener('change', () => {
                        const opt = authorSelect.options[authorSelect.selectedIndex];
                        authorInput.value = opt?.dataset.username || '';
                        const dd = document.getElementById('publishPostAsDropdown');
                        if (dd) dd.style.display = 'none';
                    });
                }
            } else if (entries.length === 1) {
                authorSelect.style.display = 'none';
                authorInput.style.display = 'block';
                authorInput.readOnly = true;
                authorInput.value = entries[0].username;
            } else {
                authorSelect.style.display = 'none';
                authorInput.style.display = 'block';
                authorInput.readOnly = false;
                authorInput.value = '';
                authorInput.placeholder = 'Sign in to set username';
            }
        };


        let selectedPublishAvatarTag = '@AVATAR';

        function setPublishPostButtonMode(mode) {
            const btn = document.getElementById('submitSocialPostButton');
            const label = document.getElementById('submitSocialPostBtnLabel');
            const caret = document.getElementById('submitSocialPostBtnCaret');
            const dd = document.getElementById('publishPostAsDropdown');
            if (dd) dd.style.display = 'none';
            if (mode === 'edit') {
                if (label) label.textContent = 'Save Changes';
                else if (btn) btn.textContent = 'Save Changes';
                if (caret) caret.style.display = 'none';
            } else {
                if (label) label.textContent = 'Publish Post As';
                else if (btn) btn.textContent = 'Publish Post As';
                if (caret) caret.style.display = 'inline-block';
            }
        }

        function parseAvatarTagsFromString(raw) {
            const str = String(raw || '').trim();
            if (!str || str.toLowerCase() === 'select' || str.startsWith('Write your industries')) return [];
            return str
                .split(/[,;/]+/)
                .map(s => s.trim())
                .filter(s => s && s.toLowerCase() !== 'select')
                .map(s => '@' + s.replace(/^@+/, '').toLowerCase().replace(/\s+/g, '-'));
        }

        function getSelectedPostAuthorInfo() {
            const authorSelect = document.getElementById('newPostAuthorSelect');
            let activeType = 'personal';
            let uid = '';
            try {
                const sessions = JSON.parse(localStorage.getItem('infinityAccountSessions') || '{}') || {};
                const ud = JSON.parse(localStorage.getItem('userData') || 'null');
                if (authorSelect && authorSelect.style.display !== 'none' && authorSelect.options.length > 0) {
                    activeType = authorSelect.value || 'personal';
                    uid = sessions[activeType]?.profile?.id || '';
                } else if (ud?.profile) {
                    activeType = ud.profile.account_type || 'personal';
                    uid = ud.profile.id || '';
                } else {
                    const firstKey = ['personal', 'student', 'creator', 'business', 'government'].find(t => sessions[t]?.profile);
                    if (firstKey) {
                        activeType = firstKey;
                        uid = sessions[firstKey].profile.id || '';
                    }
                }
            } catch {}
            return { activeType: String(activeType).toLowerCase(), uid: String(uid || '') };
        }

        async function getPublishPostAsAvatars() {
            const { activeType, uid } = getSelectedPostAuthorInfo();
            const tags = [];
            const seen = new Set();
            const addTag = (t) => {
                const val = String(t || '').trim();
                if (!val) return;
                const key = val.toLowerCase();
                if (!seen.has(key)) {
                    seen.add(key);
                    tags.push(val);
                }
            };

            if (activeType === 'creator') {
                try {
                    const wpRaw = uid ? localStorage.getItem('hai_superhero_worker_profile_' + uid) : null;
                    if (wpRaw) {
                        const wp = JSON.parse(wpRaw);
                        if (Array.isArray(wp.professions)) {
                            wp.professions.forEach(p => parseAvatarTagsFromString(p).forEach(addTag));
                        }
                        if (wp.profession) parseAvatarTagsFromString(wp.profession).forEach(addTag);
                    }
                } catch {}

                if (uid) {
                    try {
                        const wpRes = await fetch('/api/worker/profile?user_id=' + encodeURIComponent(uid), { credentials: 'include', cache: 'no-store' });
                        if (wpRes.ok) {
                            const wpJson = await wpRes.json().catch(() => ({}));
                            const wp = wpJson?.data;
                            if (wp) {
                                const secProfs = Array.isArray(wp.sections?.professions) ? wp.sections.professions : [];
                                secProfs.forEach(p => parseAvatarTagsFromString(p).forEach(addTag));
                                if (wp.work_avatar) parseAvatarTagsFromString(wp.work_avatar).forEach(addTag);
                                if (wp.profession) parseAvatarTagsFromString(wp.profession).forEach(addTag);
                            }
                        }
                    } catch {}
                }
            } else if (activeType === 'business') {
                try {
                    const bizCached = uid ? localStorage.getItem('infinity_business_avatar_' + uid) : null;
                    if (bizCached) parseAvatarTagsFromString(bizCached).forEach(addTag);
                } catch {}

                if (uid) {
                    try {
                        const bpRes = await fetch('/api/business/profile?user_id=' + encodeURIComponent(uid), { credentials: 'include', cache: 'no-store' });
                        if (bpRes.ok) {
                            const bpJson = await bpRes.json().catch(() => ({}));
                            const bp = bpJson?.data;
                            if (bp?.business_avatar) {
                                parseAvatarTagsFromString(bp.business_avatar).forEach(addTag);
                            }
                        }
                    } catch {}
                }
            }

            return tags;
        }

        async function handlePublishPostAsClick(event) {
            if (event) event.stopPropagation();
            if (editingSocialPostCard) {
                submitNewSocialPost();
                return;
            }
            const dd = document.getElementById('publishPostAsDropdown');
            if (!dd) {
                submitNewSocialPost('@Self');
                return;
            }
            if (dd.style.display === 'flex') {
                dd.style.display = 'none';
                return;
            }

            // Fetch real updated avatars silently (do not flash dropdown unless >1 exist)
            const rawAvatars = await getPublishPostAsAvatars();
            const updatedAvatars = (Array.isArray(rawAvatars) ? rawAvatars : []).filter((t) => {
                const low = String(t || '').trim().toLowerCase();
                return Boolean(low) && low !== '@self' && low !== '@avatar';
            });

            // 0 updated avatars -> publish directly as @Self without asking
            if (updatedAvatars.length === 0) {
                dd.style.display = 'none';
                selectedPublishAvatarTag = '@Self';
                submitNewSocialPost('@Self');
                return;
            }

            // 1 updated avatar -> publish directly with that one avatar without asking
            if (updatedAvatars.length === 1) {
                dd.style.display = 'none';
                selectedPublishAvatarTag = updatedAvatars[0];
                submitNewSocialPost(updatedAvatars[0]);
                return;
            }

            // >1 updated avatars -> ask user to pick from dropdown
            const avatars = updatedAvatars.slice();
            avatars.push('@Self');
            dd.style.display = 'flex';
            dd.innerHTML = '';
            avatars.forEach((av) => {
                const opt = document.createElement('button');
                opt.type = 'button';
                opt.style.cssText = 'width:100%;padding:10px 12px;border:none;border-radius:7px;background:#1c202c;color:#facc15;font-weight:800;font-size:0.92rem;text-align:left;cursor:pointer;display:flex;align-items:center;justify-content:space-between;';
                opt.innerHTML = `<span>${escapeHtml(av)}</span><span style="font-size:0.75rem;color:#00f0ff;font-weight:700;">Publish</span>`;
                opt.onmouseenter = () => { opt.style.background = '#262b3b'; };
                opt.onmouseleave = () => { opt.style.background = '#1c202c'; };
                opt.onclick = () => {
                    dd.style.display = 'none';
                    selectedPublishAvatarTag = av;
                    submitNewSocialPost(av);
                };
                dd.appendChild(opt);
            });
        }
        window.handlePublishPostAsClick = handlePublishPostAsClick;

        function openPostCreatorModal() {
            // If opening POST from ANY other account's profile (user/work/student/business/government/company),
            // switch back to the Home page first so the Create New Post modal opens on Home, not on their page.
            try {
                const _apOv = document.getElementById('authorProfileOverlay');
                const _wpOv = document.getElementById('workerProfileOverlay');
                const _spOv = document.getElementById('studentProfilePage');
                const _isVisible = (el) => {
                    if (!el || el.style.display === 'none') return false;
                    try { const cs = window.getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden'; } catch { return false; }
                };
                const _isViewingOther =
                    document.body.classList.contains('viewing-other-profile') ||
                    _isVisible(_apOv) ||
                    _isVisible(_wpOv) ||
                    (_isVisible(_spOv) && _spOv.dataset && _spOv.dataset.readonly === 'true');
                if (_isViewingOther) {
                    if (_isVisible(_apOv) && typeof window.closeAuthorProfilePage === 'function') window.closeAuthorProfilePage();
                    if (_isVisible(_wpOv) && typeof closeWorkerProfilePage === 'function') closeWorkerProfilePage();
                    if (_isVisible(_spOv) && typeof window.closeReadOnlyStudentProfile === 'function') window.closeReadOnlyStudentProfile();
                    if (_apOv) _apOv.style.display = 'none';
                    if (_wpOv) _wpOv.style.display = 'none';
                    if (_spOv && _spOv.dataset && _spOv.dataset.readonly === 'true') _spOv.style.display = 'none';
                    document.body.classList.remove('viewing-other-profile');
                    const _sm = document.getElementById('socialMediaPage');
                    if (_sm) _sm.style.display = 'flex';
                    const _mh = document.getElementById('mainHeader');
                    if (_mh) _mh.classList.remove('hidden');
                    const _ff = document.querySelector('.fixed-footer');
                    if (_ff) _ff.style.display = 'flex';
                    const _footerItems = document.querySelectorAll('.fixed-footer .footer-item');
                    if (_footerItems && _footerItems[2]) {
                        _footerItems.forEach(item => item.classList.remove('active'));
                        _footerItems[2].classList.add('active');
                    }
                    const _sf = document.getElementById('socialFeed');
                    if (_sf) _sf.style.display = '';
                    try { localStorage.setItem('infinityActivePageView', 'home'); } catch {}
                    if (typeof setHomeFeedFloatingActionsVisible === 'function') setHomeFeedFloatingActionsVisible(true);
                    if (typeof window.resetInfinityUrlToHome === 'function') window.resetInfinityUrlToHome(true);
                }
            } catch {}
            if (typeof window.clearScheduledPostTime === 'function') window.clearScheduledPostTime();
            window.populatePostAuthorSelector();
            editingSocialPostCard = null;
            newPostUploadedImageUrls = [];
            newPostImageUploadInProgress = false;
            if (typeof renderNewPostImagePreviews === 'function') renderNewPostImagePreviews('');
            document.getElementById('newPostType').disabled = false;
            resetAdditionalPostTypes();
            const _t = document.getElementById('newPostItemTitle');
            const _s = document.getElementById('newPostItemSubtitle');
            const _d = document.getElementById('newPostItemDescription');
            if (_t) _t.value = '';
            if (_s) _s.value = '';
            if (_d) _d.value = '';
            ['newPostServiceInitialMinPrice', 'newPostServiceInitialMaxPrice', 'newPostServiceFinalMinPrice', 'newPostServiceFinalMaxPrice', 'newPostServiceCategory', 'newPostServiceRating'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.value = '';
            });
            if (typeof window.toggleNewPostMediaInputs === 'function') window.toggleNewPostMediaInputs();
            setPublishPostButtonMode('create');
            document.getElementById('postCreatorModal').style.display = 'flex';
        }

        async function compressImageForFastUpload(file) {
            try {
                if (!file) return file;
                const isImgMime = Boolean(file.type && file.type.startsWith('image/'));
                const isImgExt = /\.(jpe?g|png|gif|webp|bmp|svg|avif|heic|heif|ico|jfif|tiff?)$/i.test(file.name || '');
                if (!isImgMime && !isImgExt) return file;
                if (file.type === 'image/gif') return file;
                if ((file.type === 'image/jpeg' || file.type === 'image/png') && file.size <= 260 * 1024) return file;
                const dataUrl = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result);
                    reader.onerror = reject;
                    reader.readAsDataURL(file);
                });
                const img = await new Promise((resolve, reject) => {
                    const im = new Image();
                    im.onload = () => resolve(im);
                    im.onerror = reject;
                    im.src = dataUrl;
                });
                const maxDim = 1440;
                let w = img.naturalWidth || img.width;
                let h = img.naturalHeight || img.height;
                if (w > maxDim || h > maxDim) {
                    const ratio = Math.min(maxDim / w, maxDim / h);
                    w = Math.round(w * ratio);
                    h = Math.round(h * ratio);
                }
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                if (!ctx) return file;
                ctx.drawImage(img, 0, 0, w, h);
                const outType = 'image/jpeg';
                const blob = await new Promise(resolve => canvas.toBlob(resolve, outType, 0.85));
                if (!blob) return file;
                if (file.type === 'image/jpeg' && blob.size >= file.size) return file;
                const ext = '.jpg';
                const baseName = (file.name || 'image').replace(/\.[^.]+$/, '');
                return new File([blob], baseName + ext, { type: outType });
            } catch {
                return file;
            }
        }

        window.uploadImageToImgBB = async function (file, folder = 'works') {
            if (!file) return '';
            const fastFile = await compressImageForFastUpload(file);
            const fd = new FormData();
            fd.append('file', fastFile);
            fd.append('folder', folder);
            const res = await fetch('/api/worker/upload', {
                method: 'POST',
                credentials: 'include',
                body: fd
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok || !json?.success || !json?.data?.url) {
                const msg = json?.error?.message || (res.status === 401 ? 'Please sign in to upload images.' : 'ImgBB image upload failed.');
                alert(msg);
                return '';
            }
            return json.data.url;
        };

        window.applyProfileFeedAvatarToDom = function (avatarUrl) {
            const url = typeof avatarUrl === 'string' ? avatarUrl.trim() : '';
            ['userInfoSection', 'userFeedSection', 'visitorUserFeedSection', 'infoHubFeedSection', 'userProfileHeaderModalBody'].forEach(containerId => {
                const container = document.getElementById(containerId);
                if (!container) return;
                container.querySelectorAll('[data-feed-avatar-img]').forEach(img => {
                    if (url) {
                        img.src = url;
                        img.style.display = 'block';
                    } else {
                        img.removeAttribute('src');
                        img.style.display = 'none';
                    }
                });
            });
            if (url) {
                const avatarImgHtml = `<img src="${escapeHtml(url)}" alt="Profile" style="width: 100%; height: 100%; object-fit: cover; border-radius: inherit; display: block;" />`;
                document.querySelectorAll('.header-profile-trigger[data-authenticated="true"]').forEach(trigger => {
                    trigger.innerHTML = avatarImgHtml;
                });
                let activeUid = '';
                try {
                    const parsed = JSON.parse(localStorage.getItem('userData') || 'null');
                    activeUid = String(parsed?.profile?.id || parsed?.user?.id || '').trim();
                } catch {}
                ['#userFeed', '#visitorFeed'].forEach(sel => {
                    document.querySelectorAll(sel + ' .social-post-card:not([data-db-synced="true"]) .post-avatar').forEach(av => {
                        av.innerHTML = avatarImgHtml;
                        av.style.overflow = 'hidden';
                    });
                });
                if (activeUid) {
                    document.querySelectorAll('.social-post-card[data-author-id="' + activeUid + '"]').forEach(card => {
                        card.dataset.authorAvatar = url;
                        const av = card.querySelector(':scope > .post-header > .post-avatar');
                        if (av) {
                            av.innerHTML = avatarImgHtml;
                            av.style.overflow = 'hidden';
                        }
                    });
                }
                try {
                    const raw = localStorage.getItem('userData');
                    if (raw) {
                        const parsed = JSON.parse(raw);
                        if (parsed && parsed.profile) {
                            parsed.profile.avatar_url = url;
                            localStorage.setItem('userData', JSON.stringify(parsed));
                            const acctType = parsed.profile.account_type || 'personal';
                            const sessions = JSON.parse(localStorage.getItem('infinityAccountSessions') || '{}') || {};
                            if (sessions[acctType] && sessions[acctType].profile) {
                                sessions[acctType].profile.avatar_url = url;
                                localStorage.setItem('infinityAccountSessions', JSON.stringify(sessions));
                            }
                            const uid = String(parsed.profile.id || parsed.user?.id || '').trim();
                            const cachedNets = JSON.parse(localStorage.getItem('myNetworks') || '[]');
                            if (uid && Array.isArray(cachedNets)) {
                                const updatedNets = cachedNets.map(n => (n && String(n.owner_id) === uid ? { ...n, image_url: url } : n));
                                localStorage.setItem('myNetworks', JSON.stringify(updatedNets));
                            }
                        }
                    }
                    networksDbSynced = false;
                } catch {}
            }
        };

        let activeProfileContactCtx = { userId: '', onSaved: null };

        window.applyProfileContactToDom = function (contactData, scopeIds) {
            const phone = String(contactData?.contact_phone || '').trim();
            const email = String(contactData?.contact_email || '').trim();
            const loc = String(contactData?.contact_location || '').trim();
            const targets = Array.isArray(scopeIds) && scopeIds.length > 0
                ? scopeIds
                : ['userInfoSection', 'userFeedSection', 'visitorUserFeedSection', 'userProfileHeaderModalBody', 'studentProfilePage'];
            targets.forEach(id => {
                const container = document.getElementById(id);
                if (!container) return;
                const isRo = Boolean(container.querySelector('.profile-contact-icons-row[data-readonly="true"]'));
                container.querySelectorAll('[data-contact-kind="phone"]').forEach(pBtn => {
                    pBtn.dataset.contactValue = phone;
                    pBtn.classList.toggle('empty-readonly', Boolean(isRo && !phone));
                });
                container.querySelectorAll('[data-contact-kind="email"]').forEach(eBtn => {
                    eBtn.dataset.contactValue = email;
                    eBtn.classList.toggle('empty-readonly', Boolean(isRo && !email));
                });
                container.querySelectorAll('[data-contact-kind="location"]').forEach(lBtn => {
                    lBtn.dataset.contactValue = loc;
                    lBtn.classList.toggle('empty-readonly', Boolean(isRo && !loc));
                });
            });
        };

        const DEFAULT_INFINITY_CONTACT = {
            phone: '9963935878',
            email: 'universalcompanyteam@gmail.com',
            location: 'https://maps.app.goo.gl/6jHiViFsWVCJn2sw6'
        };

        window.openProfileContactRedirect = function (kind, rawValue) {
            let val = String(rawValue || '').trim();
            if (!val) {
                val = kind === 'phone'
                    ? DEFAULT_INFINITY_CONTACT.phone
                    : (kind === 'email' ? DEFAULT_INFINITY_CONTACT.email : DEFAULT_INFINITY_CONTACT.location);
            }
            if (kind === 'phone') {
                window.location.href = 'tel:' + val.replace(/\s+/g, '');
            } else if (kind === 'email') {
                window.location.href = 'mailto:' + val;
            } else if (kind === 'location') {
                const mapUrl = /^https?:\/\//i.test(val)
                    ? val
                    : ('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(val));
                window.open(mapUrl, '_blank', 'noopener,noreferrer');
            }
        };

        window.handlePostContactAction = async function (kind, btnEl) {
            if (typeof requireRegistrationForPostAction === 'function' && !requireRegistrationForPostAction()) return;
            const card = btnEl?.closest('.post-comment, .social-post-card');
            if (!card) return;
            let phone = String(card.dataset.authorPhone || '').trim();
            let email = String(card.dataset.authorEmail || '').trim();
            let loc = String(card.dataset.authorLocation || '').trim();
            const _wpOverlay = document.getElementById('workerProfileOverlay'); const _wpActiveId = (_wpOverlay && _wpOverlay.style.display !== 'none') ? _wpOverlay.dataset?.activeAuthorId : ''; const authorId = String(card.dataset.authorId || card.dataset.userId || _wpActiveId || document.getElementById('authorProfileOverlay')?.dataset?.activeAuthorId || '').trim();

            if ((!phone || !email || !loc) && authorId && UUID_REGEX.test(authorId)) {
                try {
                    const res = await fetch('/api/profile/contact?user_id=' + encodeURIComponent(authorId), { credentials: 'include', cache: 'no-store' });
                    if (res.ok) {
                        const j = await res.json();
                        if (j?.success && j.data) {
                            if (!phone && j.data.contact_phone) phone = String(j.data.contact_phone).trim();
                            if (!email && j.data.contact_email) email = String(j.data.contact_email).trim();
                            if (!loc && j.data.contact_location) loc = String(j.data.contact_location).trim();
                            card.dataset.authorPhone = phone;
                            card.dataset.authorEmail = email;
                            card.dataset.authorLocation = loc;
                        }
                    }
                } catch {}
            }

            if (!phone) phone = DEFAULT_INFINITY_CONTACT.phone;
            if (!email) email = DEFAULT_INFINITY_CONTACT.email;
            if (!loc) loc = DEFAULT_INFINITY_CONTACT.location;

            if (kind === 'phone') {
                window.location.href = 'tel:' + phone.replace(/\s+/g, '');
            } else if (kind === 'email') {
                window.location.href = 'mailto:' + email;
            } else if (kind === 'location') {
                const mapUrl = /^https?:\/\//i.test(loc)
                    ? loc
                    : ('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(loc));
                window.open(mapUrl, '_blank', 'noopener,noreferrer');
            } else if (kind === 'whatsapp') {
                const rawDigits = phone.replace(/[^0-9]/g, '');
                if (!rawDigits) { alert('WhatsApp number not valid.'); return; }
                const digits = rawDigits.length === 10 ? ('91' + rawDigits) : rawDigits;
                window.open('https://wa.me/' + digits, '_blank', 'noopener,noreferrer');
            }
        };

        window.openProfileContactModal = function (focusKind, prefillData, onSaved) {
            const modal = document.getElementById('profileContactEditModal');
            if (!modal) return;
            let activeUid = String(prefillData?.userId || '').trim();
            let storedProfile = {};
            try {
                const parsed = JSON.parse(localStorage.getItem('userData') || 'null');
                if (parsed?.profile) {
                    storedProfile = parsed.profile;
                    if (!activeUid) activeUid = String(parsed.profile.id || parsed.user?.id || '').trim();
                }
            } catch {}
            activeProfileContactCtx = { userId: activeUid, onSaved: typeof onSaved === 'function' ? onSaved : null };

            const phoneInput = document.getElementById('pcEditPhone');
            const emailInput = document.getElementById('pcEditEmail');
            const locInput = document.getElementById('pcEditLocation');
            const statusEl = document.getElementById('pcEditStatus');
            if (statusEl) { statusEl.style.display = 'none'; statusEl.textContent = ''; }

            if (phoneInput) phoneInput.value = prefillData?.contact_phone ?? storedProfile.contact_phone ?? '';
            if (emailInput) emailInput.value = prefillData?.contact_email ?? storedProfile.contact_email ?? '';
            if (locInput) locInput.value = prefillData?.contact_location ?? storedProfile.contact_location ?? '';

            modal.style.display = 'flex';
            setTimeout(() => {
                if (focusKind === 'phone' && phoneInput) phoneInput.focus();
                else if (focusKind === 'email' && emailInput) emailInput.focus();
                else if (focusKind === 'location' && locInput) locInput.focus();
            }, 30);
        };

        window.closeProfileContactModal = function () {
            const modal = document.getElementById('profileContactEditModal');
            if (modal) modal.style.display = 'none';
        };

        window.saveProfileContactModal = async function () {
            const phone = (document.getElementById('pcEditPhone')?.value || '').trim();
            const email = (document.getElementById('pcEditEmail')?.value || '').trim();
            const loc = (document.getElementById('pcEditLocation')?.value || '').trim();
            const statusEl = document.getElementById('pcEditStatus');
            const saveBtn = document.getElementById('pcEditSaveBtn');
            if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Saving...'; }
            try {
                const res = await fetch('/api/profile/contact', {
                    method: 'PUT',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        user_id: activeProfileContactCtx.userId || undefined,
                        contact_phone: phone,
                        contact_email: email,
                        contact_location: loc
                    })
                });
                const json = await res.json().catch(() => ({}));
                if (!res.ok || !json?.success) {
                    if (statusEl) {
                        statusEl.textContent = json?.error?.message || 'Failed to save contact details.';
                        statusEl.style.display = 'block';
                    }
                    return;
                }
                const saved = json.data || { contact_phone: phone, contact_email: email, contact_location: loc };
                window.applyProfileContactToDom(saved);
                if (activeProfileContactCtx.userId) {
                    document.querySelectorAll(`.social-post-card[data-author-id="${activeProfileContactCtx.userId}"]`).forEach(c => {
                        c.dataset.authorPhone = saved.contact_phone || '';
                        c.dataset.authorEmail = saved.contact_email || '';
                        c.dataset.authorLocation = saved.contact_location || '';
                    });
                }
                try {
                    const parsed = JSON.parse(localStorage.getItem('userData') || 'null');
                    if (parsed?.profile) {
                        parsed.profile.contact_phone = saved.contact_phone || '';
                        parsed.profile.contact_email = saved.contact_email || '';
                        parsed.profile.contact_location = saved.contact_location || '';
                        localStorage.setItem('userData', JSON.stringify(parsed));
                        const acctType = parsed.profile.account_type || 'personal';
                        const sessions = JSON.parse(localStorage.getItem('infinityAccountSessions') || '{}') || {};
                        if (sessions[acctType]?.profile) {
                            sessions[acctType].profile.contact_phone = saved.contact_phone || '';
                            sessions[acctType].profile.contact_email = saved.contact_email || '';
                            sessions[acctType].profile.contact_location = saved.contact_location || '';
                            localStorage.setItem('infinityAccountSessions', JSON.stringify(sessions));
                        }
                    }
                } catch {}
                if (activeProfileContactCtx.onSaved) {
                    activeProfileContactCtx.onSaved(saved);
                }
                window.closeProfileContactModal();
            } catch {
                if (statusEl) {
                    statusEl.textContent = 'Network error while saving.';
                    statusEl.style.display = 'block';
                }
            } finally {
                if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Save'; }
            }
        };

        window.handleProfileContactIconClick = function (kind, btnEl) {
            const isReadOnly = Boolean(btnEl?.closest('#authorProfileOverlay') || btnEl?.closest('[data-readonly="true"]'));
            if (isReadOnly) {
                window.openProfileContactRedirect(kind, btnEl?.dataset?.contactValue || '');
                return;
            }
            const container = btnEl?.closest('#visitorUserFeedSection, #userFeedSection, #studentProfilePage');
            const isStudentCtx = Boolean(btnEl?.closest('#studentProfilePage'));
            const pVal = container?.querySelector('[data-contact-kind="phone"]')?.dataset?.contactValue;
            const eVal = container?.querySelector('[data-contact-kind="email"]')?.dataset?.contactValue;
            const lVal = container?.querySelector('[data-contact-kind="location"]')?.dataset?.contactValue;
            let targetUid = '';
            if (isStudentCtx) {
                try {
                    const sessions = JSON.parse(localStorage.getItem('infinityAccountSessions') || '{}') || {};
                    targetUid = String(sessions?.student?.profile?.id || '').trim();
                } catch {}
            }
            window.openProfileContactModal(kind, {
                userId: targetUid || undefined,
                contact_phone: pVal,
                contact_email: eVal,
                contact_location: lVal
            });
        };

        window.handleProfileFeedAvatarUpload = async function (input) {
            const file = input && input.files && input.files[0];
            if (!file) return;
            const url = await window.uploadImageToImgBB(file, 'profile');
            if (!url) return;
            window.applyProfileFeedAvatarToDom(url);
            try {
                let activeUid = '';
                try {
                    const parsed = JSON.parse(localStorage.getItem('userData') || 'null');
                    activeUid = String(parsed?.profile?.id || parsed?.user?.id || '').trim();
                } catch {}
                const res = await fetch('/api/profile/avatar', {
                    method: 'PUT',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ avatar_url: url, user_id: activeUid || undefined })
                });
                const json = await res.json().catch(() => ({}));
                if (!res.ok || !json?.success) {
                    alert(json?.error?.message || 'Failed to save profile image.');
                }
            } catch {
                alert('Failed to save profile image.');
            }
        };

        window.handleGetProClick = function () {
            window.open('https://www.haisuperhero.com', '_blank', 'noopener,noreferrer');
        };

        window.validateVideoDuration30Sec = function (file) {
            return new Promise((resolve) => {
                if (!file) {
                    resolve({ valid: false, duration: 0, error: 'No video file selected.' });
                    return;
                }
                const video = document.createElement('video');
                video.preload = 'metadata';
                const objectUrl = URL.createObjectURL(file);
                let settled = false;
                const finish = (result) => {
                    if (settled) return;
                    settled = true;
                    URL.revokeObjectURL(objectUrl);
                    resolve(result);
                };
                video.onloadedmetadata = () => {
                    const duration = Number(video.duration);
                    if (!Number.isFinite(duration) || duration <= 0) {
                        finish({ valid: false, duration: 0, error: 'Could not determine video duration.' });
                        return;
                    }
                    if (duration > 30.05) {
                        finish({
                            valid: false,
                            duration,
                            error: `Video is ${Math.round(duration)}s long. Only videos up to 30 seconds are allowed. Click "Get Pro" to upload longer videos.`
                        });
                        return;
                    }
                    finish({ valid: true, duration });
                };
                video.onerror = () => {
                    finish({ valid: false, duration: 0, error: 'Invalid or unsupported video file.' });
                };
                video.src = objectUrl;
            });
        };

        window.uploadVideoToStorage = async function (file, folder = 'works') {
            if (!file) return '';
            const check = await window.validateVideoDuration30Sec(file);
            if (!check.valid) {
                alert(check.error);
                return '';
            }
            const fd = new FormData();
            fd.append('file', file);
            fd.append('folder', folder);
            const res = await fetch('/api/worker/upload', {
                method: 'POST',
                credentials: 'include',
                body: fd
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok || !json?.success || !json?.data?.url) {
                const msg = json?.error?.message || (res.status === 401 ? 'Please sign in to upload videos.' : 'Video upload failed.');
                alert(msg);
                return '';
            }
            return json.data.url;
        };


        let selectedExtraPostTypes = [];

        function resetAdditionalPostTypes() {
            selectedExtraPostTypes = [];
            const chipsEl = document.getElementById('selectedPostTypesChips');
            const pickerEl = document.getElementById('additionalPostTypesPicker');
            if (chipsEl) { chipsEl.innerHTML = ''; chipsEl.style.display = 'none'; }
            if (pickerEl) { pickerEl.innerHTML = ''; pickerEl.style.display = 'none'; }
        }

        function renderSelectedPostTypeChips() {
            const chipsEl = document.getElementById('selectedPostTypesChips');
            const selectEl = document.getElementById('newPostType');
            if (!chipsEl || !selectEl) return;
            const primary = selectEl.value;
            selectedExtraPostTypes = selectedExtraPostTypes.filter(t => t !== primary);
            if (selectedExtraPostTypes.length === 0) {
                chipsEl.innerHTML = '';
                chipsEl.style.display = 'none';
                return;
            }
            chipsEl.innerHTML = '';
            selectedExtraPostTypes.forEach(t => {
                const opt = Array.from(selectEl.options).find(o => o.value === t);
                const label = opt ? opt.textContent : t;
                const chip = document.createElement('span');
                chip.style.cssText = 'display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:rgba(139,92,246,0.18);border:1px solid rgba(139,92,246,0.55);color:#e9d5ff;font-size:0.78rem;font-weight:700;';
                const txt = document.createElement('span');
                txt.textContent = '+ ' + label;
                const rm = document.createElement('button');
                rm.type = 'button';
                rm.textContent = '×';
                rm.style.cssText = 'background:none;border:none;color:#e9d5ff;cursor:pointer;font-size:0.95rem;line-height:1;padding:0;';
                rm.onclick = () => {
                    selectedExtraPostTypes = selectedExtraPostTypes.filter(x => x !== t);
                    if (typeof window.toggleNewPostMediaInputs === 'function') {
                        window.toggleNewPostMediaInputs();
                    } else {
                        renderSelectedPostTypeChips();
                        renderAdditionalPostTypesPickerOptions();
                    }
                };
                chip.append(txt, rm);
                chipsEl.appendChild(chip);
            });
            chipsEl.style.display = 'flex';
        }

        function renderAdditionalPostTypesPickerOptions() {
            const pickerEl = document.getElementById('additionalPostTypesPicker');
            const selectEl = document.getElementById('newPostType');
            if (!pickerEl || !selectEl) return;
            const primary = selectEl.value;
            pickerEl.innerHTML = '';
            Array.from(selectEl.options).forEach(opt => {
                const val = opt.value;
                const isPrimary = val === primary;
                const isSelected = isPrimary || selectedExtraPostTypes.includes(val);
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.textContent = opt.textContent;
                btn.disabled = isPrimary;
                btn.style.cssText = isSelected
                    ? 'padding:5px 10px;border-radius:999px;border:1px solid #00f0ff;background:rgba(0,240,255,0.2);color:#fff;font-size:0.78rem;font-weight:700;cursor:' + (isPrimary ? 'default' : 'pointer') + ';opacity:' + (isPrimary ? '0.65' : '1') + ';'
                    : 'padding:5px 10px;border-radius:999px;border:1px solid #333;background:#1f212b;color:#ccc;font-size:0.78rem;font-weight:600;cursor:pointer;';
                btn.onclick = () => {
                    if (isPrimary) return;
                    if (selectedExtraPostTypes.includes(val)) {
                        selectedExtraPostTypes = selectedExtraPostTypes.filter(x => x !== val);
                    } else {
                        selectedExtraPostTypes.push(val);
                    }
                    if (typeof window.toggleNewPostMediaInputs === 'function') {
                        window.toggleNewPostMediaInputs();
                    } else {
                        renderSelectedPostTypeChips();
                        renderAdditionalPostTypesPickerOptions();
                    }
                };
                pickerEl.appendChild(btn);
            });
        }

        window.toggleAdditionalPostTypesPicker = function () {
            const pickerEl = document.getElementById('additionalPostTypesPicker');
            if (!pickerEl) return;
            const isOpen = pickerEl.style.display === 'flex';
            if (isOpen) {
                pickerEl.style.display = 'none';
            } else {
                renderAdditionalPostTypesPickerOptions();
                pickerEl.style.display = 'flex';
            }
        };

        window.toggleNewPostMediaInputs = function () {
            const typeEl = document.getElementById('newPostType');
            const imgWrap = document.getElementById('newPostImageUploadWrap');
            const vidWrap = document.getElementById('newPostVideoUploadWrap');
            const audWrap = document.getElementById('newPostAudioUploadWrap');
            const fileWrap = document.getElementById('newPostFileUploadWrap');
            const urlWrap = document.getElementById('newPostMediaUrlWrap');
            const textWrap = document.getElementById('newPostTextWrap');
            const catalogWrap = document.getElementById('newPostCatalogItemWrap');
            const titleInput = document.getElementById('newPostItemTitle');
            const subInput = document.getElementById('newPostItemSubtitle');
            if (!typeEl || !imgWrap || !urlWrap) return;
            const val = typeEl.value;
            const isVideo = val === 'video';
            const isAudio = val === 'audio';
            const isFile = val === 'file';
            const isText = val === 'text';
            const combinedTypes = [val, ...(Array.isArray(selectedExtraPostTypes) ? selectedExtraPostTypes : [])];
            const firstCatalogType = combinedTypes.find(t => ['product', 'service', 'vacancy'].includes(t));
            const isCatalogItem = Boolean(firstCatalogType);
            if (textWrap) textWrap.style.display = isCatalogItem ? 'none' : 'block';
            if (catalogWrap) catalogWrap.style.display = isCatalogItem ? 'flex' : 'none';
            const prodExtraEl = document.getElementById('newPostProductExtraFields');
            if (prodExtraEl) prodExtraEl.style.display = firstCatalogType === 'product' ? 'flex' : 'none';
            const svcExtraEl = document.getElementById('newPostServiceExtraFields');
            if (svcExtraEl) svcExtraEl.style.display = firstCatalogType === 'service' ? 'flex' : 'none';
            const subWrapEl = document.getElementById('newPostItemSubtitleWrap');
            if (subWrapEl) subWrapEl.style.display = firstCatalogType === 'service' ? 'none' : 'block';
            const subLabelEl = document.getElementById('newPostItemSubtitleLabel');
            if (subLabelEl) {
                subLabelEl.textContent = firstCatalogType === 'product'
                    ? 'Final Value / Price (₹)'
                    : 'Price / Subtitle';
            }
            if (isCatalogItem && titleInput && subInput) {
                if (firstCatalogType === 'product') subInput.placeholder = 'e.g. 327';
            }
            if (typeof updateNewPostProductOfferPreview === 'function') updateNewPostProductOfferPreview();
            if (isCatalogItem && titleInput && subInput) {
                if (combinedTypes.includes('product')) {
                    titleInput.placeholder = 'e.g. Water Pump 1HP';
                    subInput.placeholder = 'e.g. Product • ₹4,500';
                } else if (firstCatalogType === 'service') {
                    titleInput.placeholder = 'e.g. Electrical Fitting';
                    subInput.placeholder = 'e.g. Service • ₹500';
                } else if (firstCatalogType === 'vacancy') {
                    titleInput.placeholder = 'e.g. Store Helper';
                    subInput.placeholder = 'e.g. Salary: ₹12,000 / month';
                }
            }
            imgWrap.style.display = (isText || isVideo || isAudio || isFile) ? 'none' : 'block';
            if (vidWrap) vidWrap.style.display = isVideo ? 'block' : 'none';
            if (audWrap) audWrap.style.display = isAudio ? 'block' : 'none';
            if (fileWrap) fileWrap.style.display = isFile ? 'block' : 'none';
            urlWrap.style.display = 'none';
            renderSelectedPostTypeChips();
            if (document.getElementById('additionalPostTypesPicker')?.style.display === 'flex') renderAdditionalPostTypesPickerOptions();
        };

        window.revealNewPostVideoOptions = function () {
            const chooseBtn = document.getElementById('newPostChooseVideoBtn');
            const optionsRow = document.getElementById('newPostVideoOptionsRow');
            if (chooseBtn) chooseBtn.style.display = 'none';
            if (optionsRow) optionsRow.style.display = 'flex';
        };

        window.revealNewPostVideoUrlInput = function () {
            const urlRow = document.getElementById('newPostVideoUrlRow');
            const urlInput = document.getElementById('newPostVideoUrlInput');
            if (urlRow) {
                urlRow.style.display = 'flex';
                urlInput?.focus();
            }
        };

        window.syncNewPostVideoUrl = function (val) {
            const mainUrlInput = document.getElementById('newPostMediaUrl');
            if (mainUrlInput) mainUrlInput.value = val;
        };

        window.applyNewPostVideoUrl = function () {
            const urlInput = document.getElementById('newPostVideoUrlInput');
            const mainUrlInput = document.getElementById('newPostMediaUrl');
            const preview = document.getElementById('newPostVideoPreview');
            const rawUrl = (urlInput?.value || mainUrlInput?.value || '').trim();
            if (!rawUrl) return;
            if (mainUrlInput) mainUrlInput.value = rawUrl;
            if (preview) {
                preview.innerHTML = `<video controls playsinline preload="metadata" src="${normalizeExternalMediaUrl(rawUrl)}" style="width:100%;max-height:180px;border-radius:8px;margin-top:8px;background:#000;display:block;"></video>`;
            }
        };

        window.handleNewPostVideoUpload = async function (input) {
            const file = input?.files && input.files[0];
            if (!file) return;
            const preview = document.getElementById('newPostVideoPreview');
            const urlInput = document.getElementById('newPostMediaUrl');
            if (preview) {
                preview.innerHTML = '<span style="font-size:0.8rem;color:#00f0ff;">Checking video duration (max 30s)...</span>';
            }
            const check = await window.validateVideoDuration30Sec(file);
            if (!check.valid) {
                input.value = '';
                if (preview) {
                    preview.innerHTML = `<span style="font-size:0.8rem;color:#ff6b6b;">${escapeHtml(check.error)}</span>`;
                }
                alert(check.error);
                return;
            }
            if (preview) {
                preview.innerHTML = '<span style="font-size:0.8rem;color:#00f0ff;">Uploading 30s video...</span>';
            }
            const fd = new FormData();
            fd.append('file', file);
            fd.append('folder', 'works');
            const res = await fetch('/api/worker/upload', {
                method: 'POST',
                credentials: 'include',
                body: fd
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok || !json?.success || !json?.data?.url) {
                const msg = json?.error?.message || (res.status === 401 ? 'Please sign in to upload videos.' : 'Video upload failed.');
                input.value = '';
                if (preview) preview.innerHTML = `<span style="font-size:0.8rem;color:#ff6b6b;">${escapeHtml(msg)}</span>`;
                alert(msg);
                return;
            }
            const url = json.data.url;
            if (urlInput) urlInput.value = url;
            if (preview && url) {
                preview.innerHTML = `<video controls playsinline preload="metadata" src="${url}" style="width:100%;max-height:180px;border-radius:8px;margin-top:8px;background:#000;display:block;"></video>`;
            }
        };


        window.handleNewPostAudioUpload = async function (input) {
            const file = input?.files && input.files[0];
            if (!file) return;
            const preview = document.getElementById('newPostAudioPreview');
            const urlInput = document.getElementById('newPostMediaUrl');
            const audioUrlInput = document.getElementById('newPostAudioUrlInput');
            if (preview) {
                preview.style.display = 'block';
                preview.innerHTML = '<span style="font-size:0.8rem;color:#00f0ff;">Uploading audio...</span>';
            }
            const identity = typeof getActiveAccountIdentity === 'function' ? getActiveAccountIdentity() : null;
            const fd = new FormData();
            fd.append('file', file);
            if (identity?.id) fd.append('owner_id', identity.id);
            try {
                const res = await fetch('/api/media/upload-file', { method: 'POST', credentials: 'include', body: fd });
                const json = await res.json().catch(() => ({}));
                const url = json?.data?.url || '';
                if (!res.ok || !url) {
                    if (preview) preview.innerHTML = '<span style="font-size:0.8rem;color:#ff6b6b;">Upload failed.</span>';
                    return;
                }
                if (urlInput) urlInput.value = url;
                if (audioUrlInput) audioUrlInput.value = url;
                if (preview) {
                    preview.style.display = 'block';
                    preview.innerHTML = `<audio src="${url}" controls style="width:100%;margin-top:6px;"></audio>`;
                }
            } catch {
                if (preview) preview.innerHTML = '<span style="font-size:0.8rem;color:#ff6b6b;">Upload failed.</span>';
            }
        };

        window.handleNewPostFileUpload = async function (input) {
            const file = input?.files && input.files[0];
            if (!file) return;
            const preview = document.getElementById('newPostFilePreview');
            const urlInput = document.getElementById('newPostMediaUrl');
            const fileUrlInput = document.getElementById('newPostFileUrlInput');
            if (preview) {
                preview.style.display = 'block';
                preview.innerHTML = '<span style="font-size:0.8rem;color:#00f0ff;">Uploading file...</span>';
            }
            const identity = typeof getActiveAccountIdentity === 'function' ? getActiveAccountIdentity() : null;
            const fd = new FormData();
            fd.append('file', file);
            if (identity?.id) fd.append('owner_id', identity.id);
            try {
                const res = await fetch('/api/media/upload-file', { method: 'POST', credentials: 'include', body: fd });
                const json = await res.json().catch(() => ({}));
                const url = json?.data?.url || '';
                if (!res.ok || !url) {
                    if (preview) preview.innerHTML = '<span style="font-size:0.8rem;color:#ff6b6b;">Upload failed.</span>';
                    return;
                }
                if (urlInput) urlInput.value = url;
                if (fileUrlInput) fileUrlInput.value = url;
                if (preview) {
                    preview.style.display = 'block';
                    preview.innerHTML = `<div style="padding:8px 10px;background:rgba(0,240,255,0.1);border-radius:6px;color:#fff;font-size:0.85rem;"><i class="fa-solid fa-file-lines" style="color:#00f0ff;margin-right:6px;"></i>${escapeHtml(file.name)}</div>`;
                }
            } catch {
                if (preview) preview.innerHTML = '<span style="font-size:0.8rem;color:#ff6b6b;">Upload failed.</span>';
            }
        };

        let newPostUploadedImageUrls = [];
        let newPostImageUploadInProgress = false;

        function renderNewPostImagePreviews(statusText) {
            const preview = document.getElementById('newPostImagePreview');
            const urlInput = document.getElementById('newPostMediaUrl');
            if (!preview) return;
            if (urlInput) {
                urlInput.value = newPostUploadedImageUrls[0] || '';
            }
            if (newPostUploadedImageUrls.length === 0 && !statusText) {
                preview.style.display = 'none';
                preview.innerHTML = '';
                return;
            }
            preview.style.display = 'block';
            const cardsHtml = newPostUploadedImageUrls.map((url, idx) => `
                <div style="position:relative;border-radius:8px;overflow:hidden;border:1px solid #333;background:#0b0f17;aspect-ratio:1/1;">
                    <img src="${escapeHtml(url)}" alt="Uploaded preview ${idx + 1}" style="width:100%;height:100%;object-fit:cover;display:block;">
                    <button type="button" onclick="removeNewPostUploadedImage(${idx})" title="Remove image" aria-label="Remove image" style="position:absolute;top:4px;right:4px;width:22px;height:22px;border-radius:50%;border:none;background:rgba(0,0,0,0.75);color:#fff;font-size:13px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;">&times;</button>
                </div>
            `).join('');
            const gridHtml = newPostUploadedImageUrls.length > 0
                ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:8px;width:100%;">${cardsHtml}</div>`
                : '';
            const countNote = newPostUploadedImageUrls.length > 1
                ? `<div style="margin-top:6px;font-size:0.78rem;color:#00ff66;">${newPostUploadedImageUrls.length} images selected — each image will publish as a separate post.</div>`
                : '';
            const statusHtml = statusText
                ? `<div style="margin-top:6px;font-size:0.8rem;color:#00f0ff;">${escapeHtml(statusText)}</div>`
                : '';
            preview.innerHTML = gridHtml + countNote + statusHtml;
        }

        window.removeNewPostUploadedImage = function (index) {
            if (index < 0 || index >= newPostUploadedImageUrls.length) return;
            newPostUploadedImageUrls.splice(index, 1);
            renderNewPostImagePreviews('');
            const submitBtn = document.getElementById('submitSocialPostButton');
            if (submitBtn && !editingSocialPostCard && !newPostImageUploadInProgress) {
                submitBtn.textContent = newPostUploadedImageUrls.length > 1
                    ? `Publish ${newPostUploadedImageUrls.length} Posts`
                    : 'Publish Post';
            }
        };

        window.handleNewPostImageUpload = async function (input) {
            const files = Array.from(input?.files || []);
            if (!files.length) return;
            if (editingSocialPostCard) {
                const file = files[0];
                const preview = document.getElementById('newPostImagePreview');
                const urlInput = document.getElementById('newPostMediaUrl');
                if (preview) {
                    preview.style.display = 'block';
                    preview.innerHTML = '<span style="font-size:0.8rem;color:#00f0ff;">Uploading image...</span>';
                }
                const url = await window.uploadImageToImgBB(file, 'works');
                if (urlInput) urlInput.value = url;
                if (preview && url) {
                    preview.style.display = 'block';
                    preview.innerHTML = `<img src="${escapeHtml(url)}" alt="Uploaded preview" style="width:100%;height:auto;display:block;border-radius:8px;border:1px solid #333;">`;
                }
                return;
            }

            const submitBtn = document.getElementById('submitSocialPostButton');
            newPostImageUploadInProgress = true;
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.textContent = 'Uploading images...';
            }
            try {
                for (let i = 0; i < files.length; i++) {
                    renderNewPostImagePreviews(`Uploading image ${i + 1} of ${files.length}...`);
                    const url = await window.uploadImageToImgBB(files[i], 'works');
                    if (url) {
                        newPostUploadedImageUrls.push(url);
                    }
                }
                renderNewPostImagePreviews('');
            } finally {
                newPostImageUploadInProgress = false;
                if (input) input.value = '';
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = newPostUploadedImageUrls.length > 1
                        ? `Publish ${newPostUploadedImageUrls.length} Posts`
                        : 'Publish Post';
                }
            }
        };

        (function bindNewPostTypeToggle() {
            const bind = () => {
                const typeEl = document.getElementById('newPostType');
                if (typeEl && !typeEl.dataset.imgbbBound) {
                    typeEl.dataset.imgbbBound = 'true';
                    typeEl.addEventListener('change', window.toggleNewPostMediaInputs);
                    window.toggleNewPostMediaInputs();
                }
            };
            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', bind);
            } else {
                bind();
            }
        })();

        function closePostCreatorModal() {
            if (typeof window.clearScheduledPostTime === 'function') window.clearScheduledPostTime();
            newPostUploadedImageUrls = [];
            newPostImageUploadInProgress = false;
            const imgFile = document.getElementById('newPostImageFile');
            const imgPreview = document.getElementById('newPostImagePreview');
            if (imgFile) imgFile.value = '';
            if (imgPreview) { imgPreview.style.display = 'none'; imgPreview.innerHTML = ''; }
            const vidFile = document.getElementById('newPostVideoFile');
            const vidPreview = document.getElementById('newPostVideoPreview');
            const vidUrlInput = document.getElementById('newPostVideoUrlInput');
            const vidUrlRow = document.getElementById('newPostVideoUrlRow');
            if (vidFile) vidFile.value = '';
            if (vidPreview) vidPreview.innerHTML = '';
            if (vidUrlInput) vidUrlInput.value = '';
            if (vidUrlRow) vidUrlRow.style.display = 'none';
            const _t = document.getElementById('newPostItemTitle');
            const _s = document.getElementById('newPostItemSubtitle');
            const _d = document.getElementById('newPostItemDescription');
            if (_t) _t.value = '';
            if (_s) _s.value = '';
            if (_d) _d.value = '';
            ['newPostServiceInitialMinPrice', 'newPostServiceInitialMaxPrice', 'newPostServiceFinalMinPrice', 'newPostServiceFinalMaxPrice', 'newPostServiceCategory', 'newPostServiceRating'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.value = '';
            });
            document.getElementById('postCreatorModal').style.display = 'none';
            editingSocialPostCard = null;
            document.getElementById('newPostType').disabled = false;
            setPublishPostButtonMode('create');
        }

        function editSocialPost(button) {
            const post = button.closest('.social-post-card');
            if (!post || !['service', 'product', 'vacancy'].includes(post.dataset.type)) return;

            editingSocialPostCard = post;
            document.getElementById('newPostType').value = post.dataset.type;
            document.getElementById('newPostType').disabled = true;
            if (typeof window.toggleNewPostMediaInputs === 'function') window.toggleNewPostMediaInputs();
            document.getElementById('newPostAuthor').value = post.dataset.postAuthor || '';
            document.getElementById('newPostText').value = post.dataset.postCaption || '';
            const _t = document.getElementById('newPostItemTitle');
            const _s = document.getElementById('newPostItemSubtitle');
            const _d = document.getElementById('newPostItemDescription');
            if (_t) _t.value = post.dataset.itemTitle || (post.dataset.postCaption || '').split(/\r?\n/)[0] || '';
            if (_s) _s.value = post.dataset.itemSubtitle || '';
            if (_d) _d.value = post.dataset.itemDescription || post.dataset.postCaption || '';
            document.getElementById('newPostMediaUrl').value = post.dataset.postMediaUrl || '';
            setPublishPostButtonMode('edit');
            document.getElementById('postCreatorModal').style.display = 'flex';
        }

        function getSocialPostMediaHtml(type, mediaUrl) {
            const safeUrl = mediaUrl ? escapeHtml(mediaUrl) : '';
            if (!safeUrl) return '';
            if (type === 'video') {
                return `<div class="post-media-container"><video src="${safeUrl}" controls playsinline></video></div>`;
            }
            if (type === 'audio') {
                return `<div class="post-media-container" style="padding: 15px;"><audio src="${safeUrl}" controls style="width:100%;"></audio></div>`;
            }
            if (type === 'file') {
                return `<div class="post-media-container" style="padding: 15px; background: rgba(255,255,255,0.05); text-align: center;"><a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="color: #00f0ff; text-decoration: none; font-weight: bold;"><i class="fa-solid fa-file-arrow-down"></i> Download Attached File</a></div>`;
            }
            return `<div class="post-media-container"><img src="${safeUrl}" alt="Post Media"></div>`;
        }

        function getCategoryTitle(type) {
            const titles = {
                service: 'Service',
                product: 'Product',
                vacancy: 'Vacancy',
                work: 'Works',
                join: 'Join',
                hire: 'Hire',
                marketing: 'Marketing',
                freelancing: 'Freelancing',
                ads: 'Ads',
                payments: 'Payments',
                'to-let': 'To-Let',
                free: 'Free'
            };
            return titles[type] || type;
        }

    function formatPostDateOnly(isoOrText) {
        if (!isoOrText) {
            return new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
        }
        const d = new Date(isoOrText);
        if (!Number.isNaN(d.getTime())) {
            return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
        }
        return String(isoOrText).replace(/\s*[•·]\s*.*$/, '').trim();
    }

    function resolvePostAvatarTag(author) {
        const rawTag = String(author?.avatar_tag || '').trim();
        if (rawTag) {
            if (rawTag.toUpperCase() === '@AVATAR' || rawTag.toUpperCase() === 'AVATAR') return '@AVATAR';
            if (rawTag.toLowerCase() === '@self' || rawTag.toLowerCase() === 'self') return '@Self';
            const cleaned = rawTag.replace(/^(?:♾️|♾|∞|@)+/u, '').trim().toLowerCase();
            return cleaned ? '@' + cleaned : '@AVATAR';
        }
        const acct = String(author?.account_type || '').toLowerCase();
        if (acct === 'business') return '@AVATAR';
        const profRaw = String(author?.profession || '').trim();
        if (profRaw && profRaw.toLowerCase() !== 'select') {
            const parts = profRaw.split(',').map(s => s.trim()).filter(s => s && s.toLowerCase() !== 'select');
            if (parts.length === 1) return '@' + parts[0].replace(/^@+/, '').toLowerCase();
        }
        return '@AVATAR';
    }

    function togglePostUsernameInfo(btn, event) {
        if (event) {
            event.preventDefault();
            event.stopPropagation();
        }
        if (!btn) return;
        const line = btn.closest('.post-meta-line');
        const reveal = line ? line.querySelector('.post-username-reveal') : null;
        if (reveal) {
            reveal.style.display = 'none';
            reveal.textContent = '';
        }
        const infoWrap = btn.closest('.post-author-info') || btn.closest('.post-header');
        const nameEl = infoWrap ? infoWrap.querySelector('h4') : null;
        if (!nameEl) return;

        const raw = String(btn.dataset.username || '').trim();
        const cleaned = raw.replace(/^(?:♾️|♾|∞|@)+/u, '').trim();
        const usernameDisplay = cleaned ? ('∞' + cleaned) : '∞user';

        if (!nameEl.dataset.originalNameHtml) {
            nameEl.dataset.originalNameHtml = nameEl.innerHTML;
        }

        if (nameEl.dataset.showingUsername === 'true') {
            nameEl.innerHTML = nameEl.dataset.originalNameHtml;
            nameEl.dataset.showingUsername = 'false';
        } else {
            nameEl.textContent = usernameDisplay;
            nameEl.dataset.showingUsername = 'true';
        }
    }
    window.togglePostUsernameInfo = togglePostUsernameInfo;



        window.formatPostDateOnly = formatPostDateOnly;
        window.resolvePostAvatarTag = resolvePostAvatarTag;


        function parseProductPostDetails(rawContent, fallbackTitle, postObj) {
            const plain = String(rawContent || '').replace(/<[^>]+>/g, '\n');
            const lines = plain.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
            const title = lines[0] || fallbackTitle || 'NAME OF THE PRODUCT';
            const metaLine = lines[1] || '';
            const restText = lines.slice(1).join(' ');

            const dbFinal = postObj && postObj.product_final_price !== null && postObj.product_final_price !== undefined ? Number(postObj.product_final_price) : null;
            const dbInitial = postObj && postObj.product_initial_price !== null && postObj.product_initial_price !== undefined ? Number(postObj.product_initial_price) : null;
            const dbOfferPct = postObj && postObj.product_offer_percentage !== null && postObj.product_offer_percentage !== undefined ? Number(postObj.product_offer_percentage) : null;

            const priceMatches = restText.match(/₹\s*[\d,]+(?:\.\d+)?/g) || [];
            const parsedSale = priceMatches[0] ? priceMatches[0].replace(/\s+/g, '') : '';
            const parsedMrp = priceMatches[1] ? priceMatches[1].replace(/\s+/g, '') : '';

            const formatInr = (num) => {
                if (num === null || !Number.isFinite(num)) return '';
                return '₹' + (Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2))));
            };

            const salePrice = dbFinal !== null && Number.isFinite(dbFinal) ? formatInr(dbFinal) : parsedSale;
            const mrpPrice = dbInitial !== null && Number.isFinite(dbInitial) && (dbFinal === null || dbInitial > dbFinal) ? formatInr(dbInitial) : parsedMrp;

            let discountText = '';
            if (dbOfferPct !== null && Number.isFinite(dbOfferPct) && dbOfferPct > 0) {
                discountText = `${Math.round(dbOfferPct)}% OFF`;
            } else if (dbInitial !== null && dbFinal !== null && dbInitial > dbFinal && dbInitial > 0) {
                discountText = `${Math.round(((dbInitial - dbFinal) / dbInitial) * 100)}% OFF`;
            } else {
                const discMatch = restText.match(/\(?(\d+\s*%\s*OFF)\)?/i);
                if (discMatch) {
                    discountText = discMatch[1].toUpperCase().replace(/\s+/g, ' ').trim();
                } else if (salePrice && mrpPrice) {
                    const sNum = Number(salePrice.replace(/[^\d.]/g, ''));
                    const mNum = Number(mrpPrice.replace(/[^\d.]/g, ''));
                    if (mNum > sNum && mNum > 0) {
                        discountText = `${Math.round(((mNum - sNum) / mNum) * 100)}% OFF`;
                    }
                }
            }

            let rating = '5★';
            if (postObj && postObj.product_rating !== null && postObj.product_rating !== undefined && Number.isFinite(Number(postObj.product_rating))) {
                rating = `${Number(postObj.product_rating)}★`;
            } else {
                const ratingMatch = restText.match(/(\d(?:\.\d)?)\s*★/);
                if (ratingMatch) rating = `${ratingMatch[1]}★`;
            }

            let category = 'Category';
            if (postObj && typeof postObj.product_category === 'string' && postObj.product_category.trim()) {
                category = postObj.product_category.trim();
            } else {
                const catLabelMatch = restText.match(/category\s*:\s*([^|\n•]+)/i);
                if (catLabelMatch && catLabelMatch[1].trim()) {
                    category = catLabelMatch[1].trim();
                } else if (metaLine.includes('|')) {
                    const parts = metaLine.split('|').map(p => p.trim()).filter(Boolean);
                    const catPart = parts.find(p => !/₹|\d+%\s*OFF|★|^MRP\b|^Initial\b/i.test(p));
                    if (catPart) category = catPart;
                } else if (metaLine.includes('•')) {
                    const parts = metaLine.split('•').map(p => p.trim()).filter(Boolean);
                    const catPart = parts.find(p => !/₹|\d+%\s*OFF|★|^Product$/i.test(p));
                    if (catPart) category = catPart;
                }
            }

            const description = lines.slice(2).join('\n').trim();
            return {
                title,
                salePrice: salePrice || '₹0',
                mrpPrice,
                discountText,
                category,
                rating,
                description
            };
        }

        function parseServicePostDetails(rawContent, fallbackTitle, postObj) {
            const plain = String(rawContent || '').replace(/<[^>]+>/g, '\n');
            const lines = plain.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
            const title = lines[0] || fallbackTitle || 'SERVICE NAME';
            const metaLine = lines[1] || '';
            const restText = lines.slice(1).join(' ');

            const toNumOrNull = (val) => (val !== null && val !== undefined && val !== '' && Number.isFinite(Number(val))) ? Number(val) : null;
            const dbInitMin = postObj ? toNumOrNull(postObj.service_initial_min_price) : null;
            const dbInitMax = postObj ? toNumOrNull(postObj.service_initial_max_price) : null;
            const dbFinalMin = postObj ? toNumOrNull(postObj.service_final_min_price) : null;
            const dbFinalMax = postObj ? toNumOrNull(postObj.service_final_max_price) : null;
            const dbInit = postObj ? toNumOrNull(postObj.service_initial_price) : null;
            const dbFinal = postObj ? toNumOrNull(postObj.service_final_price) : null;

            const formatInr = (num) => {
                if (num === null || !Number.isFinite(num)) return '';
                return '₹' + (Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2))));
            };
            const formatRange = (minNum, maxNum) => {
                const s1 = formatInr(minNum);
                const s2 = formatInr(maxNum);
                if (s1 && s2 && s1 !== s2) return `${s1} - ${s2}`;
                return s1 || s2 || '';
            };

            const hasRangeCols = dbInitMin !== null || dbInitMax !== null || dbFinalMin !== null || dbFinalMax !== null;
            let salePrice = '';
            let mrpPrice = '';

            if (hasRangeCols) {
                const initRange = formatRange(dbInitMin, dbInitMax);
                const finalRange = formatRange(dbFinalMin, dbFinalMax);
                if (finalRange) {
                    salePrice = finalRange;
                    if (initRange && initRange !== finalRange) mrpPrice = initRange;
                } else if (initRange) {
                    salePrice = initRange;
                }
            } else {
                const priceMatches = restText.match(/₹\s*[\d,]+(?:\.\d+)?/g) || [];
                const p1 = priceMatches[0] ? priceMatches[0].replace(/\s+/g, '') : '';
                const p2 = priceMatches[1] ? priceMatches[1].replace(/\s+/g, '') : '';
                const minStr = dbInit !== null ? formatInr(dbInit) : p1;
                const maxStr = dbFinal !== null ? formatInr(dbFinal) : p2;
                salePrice = (minStr && maxStr && minStr !== maxStr)
                    ? `${minStr} - ${maxStr}`
                    : (minStr || maxStr || '₹0');
            }
            const rangeText = salePrice || '₹0';

            let rating = '5★';
            if (postObj && postObj.service_rating !== null && postObj.service_rating !== undefined && Number.isFinite(Number(postObj.service_rating))) {
                rating = `${Number(postObj.service_rating)}★`;
            } else {
                const ratingMatch = restText.match(/(\d(?:\.\d)?)\s*★/);
                if (ratingMatch) rating = `${ratingMatch[1]}★`;
            }

            let category = 'Category';
            if (postObj && typeof postObj.service_category === 'string' && postObj.service_category.trim()) {
                category = postObj.service_category.trim();
            } else {
                const catLabelMatch = restText.match(/category\s*:\s*([^|\n•]+)/i);
                if (catLabelMatch && catLabelMatch[1].trim()) {
                    category = catLabelMatch[1].trim();
                } else if (metaLine.includes('|')) {
                    const parts = metaLine.split('|').map(p => p.trim()).filter(Boolean);
                    const catPart = parts.find(p => !/₹|★|^Service$/i.test(p));
                    if (catPart) category = catPart;
                } else if (metaLine.includes('•')) {
                    const parts = metaLine.split('•').map(p => p.trim()).filter(Boolean);
                    const catPart = parts.find(p => !/₹|★|^Service$/i.test(p));
                    if (catPart) category = catPart;
                }
            }

            const description = lines.slice(2).join('\n').trim();
            return {
                title,
                salePrice: rangeText,
                mrpPrice: mrpPrice || '',
                discountText: '',
                category,
                rating,
                description,
                buttonLabel: 'Get service'
            };
        }

        function getFeedProductCartKey(card, frame) {
            const postId = card?.dataset?.postId || '';
            const kind = frame?.dataset?.cardKind === 'service' ? 'svc' : 'prod';
            const title = frame?.dataset?.productTitle || frame?.querySelector('.product-feed-title')?.textContent?.trim() || kind;
            return postId ? `feed-${kind}-${postId}` : `feed-${kind}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        }

        function applyFeedProductSelectionToCard(targetCard, isSelected, qty) {
            if (!targetCard) return;
            const targetFrame = targetCard.querySelector('.product-feed-rainbow-frame');
            if (!targetFrame) return;
            const orderBtn = targetFrame.querySelector('.product-feed-order-btn');
            const badge = targetFrame.querySelector('.product-feed-qty-badge');
            targetCard.classList.toggle('product-selected', isSelected);
            targetFrame.classList.toggle('product-selected', isSelected);
            if (orderBtn) orderBtn.classList.toggle('selected', isSelected);
            if (badge) {
                badge.textContent = String(qty);
                badge.style.display = isSelected ? 'inline-flex' : 'none';
            }
        }

        function syncFeedProductCardSelection(card) {
            if (!card) return;
            const frame = card.querySelector('.product-feed-rainbow-frame');
            if (!frame) return;
            const key = getFeedProductCartKey(card, frame);
            const isSvc = frame.dataset.cardKind === 'service';
            const stateObj = isSvc ? serviceCartState : productCartState;
            const qty = Number(stateObj[key]?.quantity || 0) || 0;
            const isSelected = qty > 0;
            applyFeedProductSelectionToCard(card, isSelected, qty);
            document.querySelectorAll('.social-post-card.product-post-card').forEach(otherCard => {
                if (otherCard === card) return;
                const otherFrame = otherCard.querySelector('.product-feed-rainbow-frame');
                if (!otherFrame) return;
                if (getFeedProductCartKey(otherCard, otherFrame) === key) {
                    applyFeedProductSelectionToCard(otherCard, isSelected, qty);
                }
            });
        }
        window.syncFeedProductCardSelection = syncFeedProductCardSelection;

        function buildProductFeedCardHtml(details, mediaHtml, existingQty = 0, cardKind = 'product') {
            const esc = (v) => String(v ?? '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
            const mrpHtml = details.mrpPrice ? `<span class="product-feed-mrp">${esc(details.mrpPrice)}</span>` : '';
            const discHtml = details.discountText ? `<span class="product-feed-discount">(${esc(details.discountText)})</span>` : '';
            const safeMedia = mediaHtml && mediaHtml.trim()
                ? mediaHtml
                : `<div class="post-media-container"><div class="product-feed-placeholder-media"><i class="fa-regular fa-image"></i></div></div>`;
            const eyeSvg = `<svg viewBox="0 0 28 18" width="24" height="16" fill="none" aria-hidden="true"><path d="M2 9C5.5 3.5 9.8 1.5 14 1.5C18.2 1.5 22.5 3.5 26 9C22.5 14.5 18.2 16.5 14 16.5C9.8 16.5 5.5 14.5 2 9Z" stroke="#f59e0b" stroke-width="2.2" fill="#ffffff"/><circle cx="14" cy="9" r="3.6" fill="#f59e0b"/></svg>`;
            const isSelected = existingQty > 0;

            return `
                <div class="product-feed-rainbow-frame${isSelected ? ' product-selected' : ''}" data-card-kind="${esc(cardKind)}" data-product-title="${esc(details.title)}" data-product-price="${esc(details.salePrice)}" data-product-desc="${esc(details.description)}">
                    <button type="button" class="product-post-eye-btn" onclick="toggleProductPostHeader(this, event)" title="Show post author" aria-label="Show post author" aria-expanded="false">${eyeSvg}</button>
                    <div class="product-feed-info-box">
                        <div class="product-feed-top-row">
                            <div class="product-feed-title">${esc(details.title)}</div>
                            <div class="product-feed-qty-controls" onclick="event.stopPropagation()">
                                <button type="button" class="product-feed-minus-btn" onclick="decrementFeedProductQty(this, event)" title="Decrease quantity" aria-label="Decrease quantity">-</button>
                                <button type="button" class="product-feed-order-btn${isSelected ? ' selected' : ''}" onclick="orderProductFromFeedCard(this, event)">${esc(details.buttonLabel || (cardKind === 'service' ? 'Get service' : 'Order now'))} <span class="product-order-circle"><i class="fa-solid fa-check"></i></span></button>
                                <span class="product-feed-qty-badge" style="display:${isSelected ? 'inline-flex' : 'none'};">${existingQty}</span>
                                <button type="button" class="product-feed-plus-btn" onclick="incrementFeedProductQty(this, event)" title="Increase quantity" aria-label="Increase quantity">+</button>
                            </div>
                        </div>
                        <div class="product-feed-bottom-row">
                            <div class="product-feed-price-row">
                                <span class="product-feed-price">${esc(details.salePrice)}</span>
                                ${mrpHtml}
                                ${discHtml}
                            </div>
                            <div class="product-feed-meta-right">
                                <span class="product-feed-category">${esc(details.category)}</span>
                                <span class="product-feed-rating">${esc(details.rating)}</span>
                            </div>
                        </div>
                    </div>
                    <div class="product-feed-media-box">
                        ${safeMedia}
                    </div>
                </div>
            `;
        }

        function toggleProductPostHeader(btn, event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }
            const card = btn?.closest('.social-post-card');
            if (!card) return;
            const isOpen = card.classList.toggle('product-header-open');
            btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        }
        window.toggleProductPostHeader = toggleProductPostHeader;

        function upsertFeedProductIntoCart(card, frame, nextQty) {
            const postId = card.dataset.postId || '';
            const isSvc = frame.dataset.cardKind === 'service';
            const title = frame.dataset.productTitle || frame.querySelector('.product-feed-title')?.textContent?.trim() || (isSvc ? 'Service' : 'Product');
            const price = frame.dataset.productPrice || frame.querySelector('.product-feed-price')?.textContent?.trim() || '₹0';
            const desc = frame.dataset.productDesc || '';
            const imgEl = frame.querySelector('.post-media-container img');
            const imageUrl = imgEl ? imgEl.src : '';
            const key = getFeedProductCartKey(card, frame);
            const targetState = isSvc ? serviceCartState : productCartState;
            targetState[key] = {
                key,
                id: postId || key,
                title,
                subtitle: `${isSvc ? 'Service' : 'Product'} • ${price}`,
                description: desc,
                image_url: imageUrl,
                quantity: nextQty
            };
            syncFeedProductCardSelection(card);
            if (isSvc) updateServiceCartBadge();
            else updateProductCartBadge();
        }

        function incrementFeedProductQty(btn, event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }
            const card = btn?.closest('.social-post-card');
            const frame = btn?.closest('.product-feed-rainbow-frame');
            if (!card || !frame) return;
            const key = getFeedProductCartKey(card, frame);
            const isSvc = frame.dataset.cardKind === 'service';
            const targetState = isSvc ? serviceCartState : productCartState;
            const currentQty = Number(targetState[key]?.quantity || 0) || 0;
            upsertFeedProductIntoCart(card, frame, currentQty + 1);
        }
        window.incrementFeedProductQty = incrementFeedProductQty;

        function decrementFeedProductQty(btn, event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }
            const card = btn?.closest('.social-post-card');
            const frame = btn?.closest('.product-feed-rainbow-frame');
            if (!card || !frame) return;
            const key = getFeedProductCartKey(card, frame);
            const isSvc = frame.dataset.cardKind === 'service';
            const targetState = isSvc ? serviceCartState : productCartState;
            const currentQty = Number(targetState[key]?.quantity || 0) || 0;
            if (currentQty <= 1) {
                delete targetState[key];
                syncFeedProductCardSelection(card);
                if (isSvc) updateServiceCartBadge();
                else updateProductCartBadge();
            } else {
                upsertFeedProductIntoCart(card, frame, currentQty - 1);
            }
        }
        window.decrementFeedProductQty = decrementFeedProductQty;

        function orderProductFromFeedCard(btn, event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }
            const card = btn?.closest('.social-post-card');
            const frame = btn?.closest('.product-feed-rainbow-frame');
            if (!card || !frame) return;
            const isSvc = frame.dataset.cardKind === 'service';

            if (card.closest('#socialFeed')) {
                if (isSvc && typeof openServiceHub === 'function') {
                    openServiceHub();
                } else if (!isSvc && typeof openProductHub === 'function') {
                    openProductHub();
                }
                return;
            }

            if (card.closest('#apPostsFeed') || card.closest('#visitorFeed') || card.closest('#userFeed')) {
                const authorId = String(card.dataset.authorId || '').trim();
                const isOwnerFeed = Boolean(card.closest('#userFeed'));
                if (typeof openAllInfoHub === 'function') {
                    void openAllInfoHub({
                        userId: authorId || undefined,
                        readonly: !isOwnerFeed && Boolean(authorId),
                        initialTab: isSvc ? 'info-view-services' : 'info-view-all'
                    });
                }
                return;
            }

            const key = getFeedProductCartKey(card, frame);
            const targetState = isSvc ? serviceCartState : productCartState;
            const currentQty = Number(targetState[key]?.quantity || 0) || 0;
            if (currentQty > 0) {
                delete targetState[key];
                syncFeedProductCardSelection(card);
                if (isSvc) updateServiceCartBadge();
                else updateProductCartBadge();
            } else {
                upsertFeedProductIntoCart(card, frame, 1);
            }
        }
        window.orderProductFromFeedCard = orderProductFromFeedCard;

        function buildSocialPostCard(type, author, text, mediaUrl, extraMeta = null) {
            const initials = author.split(/\s+/).filter(Boolean).map(name => name[0]).join('').toUpperCase().substring(0, 2) || 'U';
            const newCard = document.createElement('div');
            const isProductType = type === 'product';
            const isServiceType = type === 'service';
            newCard.className = (isProductType || isServiceType)
                ? ('social-post-card product-post-card' + (isServiceType ? ' service-post-card' : ''))
                : 'social-post-card';
            newCard.dataset.type = type === 'job' ? 'job' : (type === 'audio' || type === 'file' ? 'image' : type);
            newCard.dataset.postType = type;
            newCard.dataset.postAuthor = author;
            newCard.dataset.postCaption = text;
            newCard.dataset.postMediaUrl = mediaUrl;
            const categoryLabel = ['service', 'product', 'vacancy'].includes(type) ?
                `<span style="font-size:0.7rem;color:#00f0ff;">#${escapeHtml(type)}</span>` :
                (type === 'job' ? '<span style="font-size:0.7rem;color:#00f0ff;">#jobrelated</span>' : '');
            const editButton = ['service', 'product', 'vacancy'].includes(type) ?
                '<button type="button" class="social-post-edit-btn" onclick="editSocialPost(this)">Edit</button>' : '';

            newCard.innerHTML = `
                <div class="post-header">
                    <div class="post-avatar" style="background: linear-gradient(135deg, #00ff66, #00f0ff); overflow:hidden;">${(() => { try { const u = JSON.parse(localStorage.getItem("userData") || "null"); const av = u?.profile?.avatar_url; return av ? `<img src="${escapeHtml(av)}" alt="${escapeHtml(author)}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block;" />` : escapeHtml(initials); } catch { return escapeHtml(initials); } })()}</div>
                    <div class="post-author-info">
                        <h4>${escapeHtml(author)} ${categoryLabel}</h4>
                        <div class="post-meta-line">
                            <span class="post-avatar-handle">@AVATAR</span>
                            <button type="button" class="post-username-info-btn" data-username="${escapeHtml(author)}" onclick="togglePostUsernameInfo(this, event)" title="View username" aria-label="View username"><i class="fa-solid fa-circle-info"></i></button>
                            <span class="post-username-reveal" style="display:none;"></span>
                            <span class="post-date-label">${escapeHtml(formatPostDateOnly())}</span>
                        </div>
                    </div>
                    <button class="follow-btn" onclick="toggleFollow(this)">+ SUPPORT</button>
                    ${editButton}
                </div>
                ${isProductType
                    ? buildProductFeedCardHtml(parseProductPostDetails(text, author), getSocialPostMediaHtml(type, mediaUrl), 0, 'product')
                    : (isServiceType
                        ? buildProductFeedCardHtml(parseServicePostDetails(text, author, extraMeta), getSocialPostMediaHtml(type, mediaUrl), 0, 'service')
                        : `<p class="post-text">${escapeHtml(text)}</p>
                ${getSocialPostMediaHtml(type, mediaUrl)}`)
                }
                <div class="post-actions">
                    <div class="action-group-left">
                        <button class="action-btn" onclick="toggleLike(this)"><i class="fa-regular fa-heart"></i><span class="action-count">0</span></button>
                        <button class="action-btn" onclick="alert('Opening comments...')"><i class="fa-regular fa-comment"></i><span class="action-count">0</span></button>
                        <button class="action-btn" onclick="toggleRepost(this)"><i class="fa-solid fa-retweet"></i><span class="action-count">0</span></button>
                    </div>
                    <div class="action-group-right">
                        <button class="action-btn" onclick="handlePostContactAction('phone', this)" title="Phone"><i class="fa-solid fa-phone"></i></button>
                        <button class="action-btn" onclick="handlePostContactAction('email', this)" title="Mail"><i class="fa-solid fa-envelope"></i></button>
                        <button class="action-btn" onclick="handlePostContactAction('location', this)" title="Location"><i class="fa-solid fa-location-dot"></i></button>
                        <button class="action-btn" onclick="handlePostContactAction('whatsapp', this)" title="WhatsApp"><i class="fa-brands fa-whatsapp"></i></button>
                        <button class="action-btn" onclick="openShareModal(this)" title="Share"><i class="fa-regular fa-paper-plane"></i></button>
                        <button class="action-btn" onclick="downloadPostMedia(this)" title="Download"><i class="fa-solid fa-download"></i></button>
                    </div>
                </div>
            `;
            return newCard;
        }

        // Build and Insert New Social Post Card Dynamically
        
        // ── SCHEDULE POST CLOCK & PICKER ──
        function formatLocalDateTimeInput(dateObj) {
            const pad = (n) => String(n).padStart(2, '0');
            return (
                dateObj.getFullYear() + '-' +
                pad(dateObj.getMonth() + 1) + '-' +
                pad(dateObj.getDate()) + 'T' +
                pad(dateObj.getHours()) + ':' +
                pad(dateObj.getMinutes())
            );
        }

        window.syncSchedulePostUI = function () {
            const input = document.getElementById('newPostScheduledAt');
            const summary = document.getElementById('schedulePostSummary');
            const label = document.getElementById('submitSocialPostBtnLabel');
            const clockBtn = document.getElementById('schedulePostClockBtn');
            const raw = input ? String(input.value || '').trim() : '';

            if (raw) {
                const dt = new Date(raw);
                const valid = Number.isFinite(dt.getTime()) && dt.getTime() > Date.now();
                if (label && !editingSocialPostCard) label.textContent = 'Schedule Post As';
                if (clockBtn) {
                    clockBtn.style.background = 'rgba(0, 240, 255, 0.2)';
                    clockBtn.style.borderColor = '#00f0ff';
                    clockBtn.style.boxShadow = '0 0 12px rgba(0, 240, 255, 0.45)';
                }
                if (summary) {
                    if (Number.isFinite(dt.getTime())) {
                        const formatted = dt.toLocaleString(undefined, {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: 'numeric',
                            minute: '2-digit'
                        });
                        summary.style.color = valid ? '#00ff9d' : '#ff6b6b';
                        summary.textContent = valid
                            ? ('Scheduled for ' + formatted)
                            : 'Please choose a future date and time.';
                    } else {
                        summary.style.color = '#ff6b6b';
                        summary.textContent = 'Invalid date/time.';
                    }
                }
            } else {
                if (label && !editingSocialPostCard) label.textContent = 'Publish Post As';
                if (clockBtn) {
                    clockBtn.style.background = '#0f1724';
                    clockBtn.style.borderColor = 'rgba(0, 240, 255, 0.5)';
                    clockBtn.style.boxShadow = 'none';
                }
                if (summary) {
                    summary.style.color = 'rgba(255,255,255,0.75)';
                    summary.textContent = 'Choose date & time to schedule this post.';
                }
            }
        };

        window.toggleSchedulePostPicker = function () {
            const panel = document.getElementById('schedulePostPickerPanel');
            const input = document.getElementById('newPostScheduledAt');
            if (!panel || !input) return;
            const willShow = panel.style.display === 'none' || !panel.style.display;
            panel.style.display = willShow ? 'block' : 'none';
            const now = new Date();
            now.setSeconds(0, 0);
            input.min = formatLocalDateTimeInput(now);
            if (willShow && !input.value) {
                const defaultTime = new Date(now.getTime() + 60 * 60 * 1000);
                defaultTime.setMinutes(Math.ceil(defaultTime.getMinutes() / 5) * 5, 0, 0);
                input.value = formatLocalDateTimeInput(defaultTime);
            }
            window.syncSchedulePostUI();
        };

        window.clearScheduledPostTime = function () {
            const panel = document.getElementById('schedulePostPickerPanel');
            const input = document.getElementById('newPostScheduledAt');
            if (input) input.value = '';
            if (panel) panel.style.display = 'none';
            window.syncSchedulePostUI();
        };

        function submitNewSocialPost(chosenAvatarTag) {
            if (newPostImageUploadInProgress) return;
            if (!window.requireInfinityAuthForPost()) return;
            if (!editingSocialPostCard && !chosenAvatarTag) {
                if (typeof handlePublishPostAsClick === 'function') {
                    void handlePublishPostAsClick();
                }
                return;
            }
            let scheduledPostIso = null;
            if (!editingSocialPostCard) {
                const _schedInput = document.getElementById('newPostScheduledAt');
                const _schedRaw = _schedInput ? String(_schedInput.value || '').trim() : '';
                if (_schedRaw) {
                    const _schedDate = new Date(_schedRaw);
                    if (!Number.isFinite(_schedDate.getTime()) || _schedDate.getTime() <= Date.now()) {
                        alert('Please select a future date and time to schedule your post.');
                        return;
                    }
                    scheduledPostIso = _schedDate.toISOString();
                }
            }
            const type = document.getElementById('newPostType').value;
            const authorSelect = document.getElementById('newPostAuthorSelect');
            let author = document.getElementById('newPostAuthor').value.trim() || 'User';
            let selectedAuthorId = '';
            let selectedAuthorType = '';
            try {
                const ud = JSON.parse(localStorage.getItem('userData') || 'null');
                if (ud?.profile?.id) selectedAuthorId = String(ud.profile.id);
                if (ud?.profile?.account_type) selectedAuthorType = String(ud.profile.account_type);
            } catch {}
            if (authorSelect && authorSelect.style.display !== 'none' && authorSelect.options.length > 0) {
                const selectedOpt = authorSelect.options[authorSelect.selectedIndex];
                const selectedType = authorSelect.value;
                selectedAuthorType = selectedType || selectedAuthorType;
                author = selectedOpt?.dataset.username || author;
                try {
                    const sessions = JSON.parse(localStorage.getItem('infinityAccountSessions') || '{}') || {};
                    if (sessions[selectedType] && sessions[selectedType].profile) {
                        localStorage.setItem('userData', JSON.stringify(sessions[selectedType]));
                        if (sessions[selectedType].profile.id) {
                            selectedAuthorId = String(sessions[selectedType].profile.id);
                        }
                    }
                } catch {}
            }
            const textEl = document.getElementById('newPostText');
            const isCatalogPostType = [type, ...(Array.isArray(selectedExtraPostTypes) ? selectedExtraPostTypes : [])].some(t => ['product', 'service', 'vacancy'].includes(t));
            const itemTitleEl = document.getElementById('newPostItemTitle');
            const itemSubtitleEl = document.getElementById('newPostItemSubtitle');
            const itemDescEl = document.getElementById('newPostItemDescription');
            const itemTitle = itemTitleEl ? itemTitleEl.value.trim() : '';
            let itemSubtitle = itemSubtitleEl ? itemSubtitleEl.value.trim() : '';
            let productInitialNum = null;
            let productFinalNum = null;
            let productOfferPct = null;
            let productCategoryVal = '';
            let productRatingNum = null;
            let serviceInitialNum = null;
            let serviceFinalNum = null;
            let serviceInitialMinNum = null;
            let serviceInitialMaxNum = null;
            let serviceFinalMinNum = null;
            let serviceFinalMaxNum = null;
            let serviceCategoryVal = '';
            let serviceRatingNum = null;
            if ([type, ...(Array.isArray(selectedExtraPostTypes) ? selectedExtraPostTypes : [])].includes('service')) {
                const initMinVal = document.getElementById('newPostServiceInitialMinPrice')?.value?.trim() || '';
                const initMaxVal = document.getElementById('newPostServiceInitialMaxPrice')?.value?.trim() || '';
                const finalMinVal = document.getElementById('newPostServiceFinalMinPrice')?.value?.trim() || '';
                const finalMaxVal = document.getElementById('newPostServiceFinalMaxPrice')?.value?.trim() || '';
                const sCatVal = document.getElementById('newPostServiceCategory')?.value?.trim() || '';
                const sRatVal = document.getElementById('newPostServiceRating')?.value?.trim() || '';
                const toDigitsNum = (v) => {
                    const d = String(v || '').replace(/[^\d.]/g, '');
                    return d ? Number(d) : null;
                };
                serviceInitialMinNum = toDigitsNum(initMinVal);
                serviceInitialMaxNum = toDigitsNum(initMaxVal);
                serviceFinalMinNum = toDigitsNum(finalMinVal);
                serviceFinalMaxNum = toDigitsNum(finalMaxVal);
                serviceInitialNum = serviceInitialMinNum;
                serviceFinalNum = serviceFinalMaxNum !== null ? serviceFinalMaxNum : serviceFinalMinNum;
                serviceCategoryVal = sCatVal;
                const sRatDigits = String(sRatVal || '').replace(/[^\d.]/g, '');
                if (sRatDigits) serviceRatingNum = Number(sRatDigits);

                const fmtInrStr = (v) => (v ? (v.includes('₹') ? v : `₹${v}`) : '');
                const fmtRangeStr = (vMin, vMax) => {
                    const a = fmtInrStr(vMin);
                    const b = fmtInrStr(vMax);
                    if (a && b && a !== b) return `${a} - ${b}`;
                    return a || b || '';
                };
                const initRangeStr = fmtRangeStr(initMinVal, initMaxVal);
                const finalRangeStr = fmtRangeStr(finalMinVal, finalMaxVal);

                const sParts = [];
                if (finalRangeStr) {
                    sParts.push(finalRangeStr);
                    if (initRangeStr && initRangeStr !== finalRangeStr) sParts.push(`Initial ${initRangeStr}`);
                } else if (initRangeStr) {
                    sParts.push(initRangeStr);
                }
                if (sCatVal) sParts.push(`Category: ${sCatVal}`);
                if (sRatVal) sParts.push(sRatVal.includes('★') ? sRatVal : `${sRatVal}★`);
                if (sParts.length > 0) itemSubtitle = sParts.join(' | ');
            }
            if ([type, ...(Array.isArray(selectedExtraPostTypes) ? selectedExtraPostTypes : [])].includes('product')) {
                const mrpVal = document.getElementById('newPostProductMrp')?.value?.trim() || '';
                const catVal = document.getElementById('newPostProductCategory')?.value?.trim() || '';
                const ratVal = document.getElementById('newPostProductRating')?.value?.trim() || '';
                const finalDigits = String(itemSubtitle || '').replace(/[^\d.]/g, '');
                const initDigits = String(mrpVal || '').replace(/[^\d.]/g, '');
                if (finalDigits) productFinalNum = Number(finalDigits);
                if (initDigits) productInitialNum = Number(initDigits);
                if (productInitialNum !== null && productFinalNum !== null && productInitialNum > productFinalNum && productInitialNum > 0) {
                    productOfferPct = Math.round(((productInitialNum - productFinalNum) / productInitialNum) * 100);
                }
                productCategoryVal = catVal;
                const ratDigits = String(ratVal || '').replace(/[^\d.]/g, '');
                if (ratDigits) productRatingNum = Number(ratDigits);
                const parts = [];
                if (itemSubtitle) parts.push(itemSubtitle.includes('₹') ? itemSubtitle : `₹${itemSubtitle}`);
                if (mrpVal) parts.push(mrpVal.includes('₹') ? `MRP ${mrpVal}` : `MRP ₹${mrpVal}`);
                if (productOfferPct !== null) parts.push(`${productOfferPct}% OFF`);
                if (catVal) parts.push(`Category: ${catVal}`);
                if (ratVal) parts.push(ratVal.includes('★') ? ratVal : `${ratVal}★`);
                if (parts.length > 0) itemSubtitle = parts.join(' | ');
            }
            const itemDesc = itemDescEl ? itemDescEl.value.trim() : '';
            const text = isCatalogPostType
                ? [itemTitle, itemSubtitle, itemDesc].filter(Boolean).join('\n')
                : textEl.value.trim();
            const richHtml = isCatalogPostType ? '' : (textEl.dataset.richHtml || '');
            const richBg = isCatalogPostType ? '' : (textEl.dataset.richBg || '');
            const mediaUrl = document.getElementById('newPostMediaUrl').value.trim();
            if (isCatalogPostType) {
                if (!itemTitle) {
                    alert('Please enter an Item Name / Title.');
                    itemTitleEl?.focus();
                    return;
                }
            } else if (!text && !mediaUrl) {
                document.getElementById('newPostText').focus();
                return;
            }
            if (mediaUrl) {
                try {
                    const parsedMediaUrl = new URL(mediaUrl);
                    if (!['http:', 'https:'].includes(parsedMediaUrl.protocol)) throw new Error('Unsupported media URL protocol');
                } catch {
                    alert('Enter a valid http or https media URL.');
                    document.getElementById('newPostMediaUrl').focus();
                    return;
                }
            }

            const postType = type === 'job' ? 'job' : (type === 'audio' || type === 'file' ? 'image' : type);
            if (editingSocialPostCard) {
                const post = editingSocialPostCard;
                post.dataset.postAuthor = author;
                post.dataset.postCaption = text;
                post.dataset.postMediaUrl = mediaUrl;
                post.querySelector('.post-avatar').textContent = author.split(/\s+/).filter(Boolean).map(name => name[0]).join('').toUpperCase().substring(0, 2) || 'U';
                post.querySelector('.post-author-info h4').innerHTML = `${escapeHtml(author)} <span style="font-size:0.7rem;color:#00f0ff;">#${escapeHtml(type)}</span>`;
                const editPostText = post.querySelector('.post-text');
                const mediaHtml = getSocialPostMediaHtml(type, mediaUrl);
                if (post.classList.contains('product-post-card')) {
                    const oldFrame = post.querySelector('.product-feed-rainbow-frame');
                    if (oldFrame) oldFrame.remove();
                    post.querySelector('.post-actions')?.insertAdjacentHTML('beforebegin', buildProductFeedCardHtml(parseProductPostDetails(text, author), mediaHtml));
                } else {
                    if (editPostText) {
                        if (richHtml) {
                            editPostText.innerHTML = richHtml;
                            if (richBg && richBg.toLowerCase() !== '#ffffff') {
                                editPostText.style.backgroundColor = richBg;
                                editPostText.style.padding = '10px';
                                editPostText.style.color = '#111';
                            }
                        } else {
                            editPostText.textContent = text;
                        }
                    }
                    post.querySelector('.post-media-container')?.remove();
                    if (mediaHtml) post.querySelector('.post-actions').insertAdjacentHTML('beforebegin', mediaHtml);
                }

                if (isCatalogPostType) {
                    post.dataset.itemTitle = itemTitle;
                    post.dataset.itemSubtitle = itemSubtitle;
                    post.dataset.itemDescription = itemDesc;
                }
                const listing = Array.from(document.querySelectorAll('.item-card[data-business-listing-id]'))
                    .find(card => card.dataset.businessListingId === post.dataset.businessListingId);
                if (listing) {
                    const title = (isCatalogPostType && itemTitle) ? itemTitle : (text.split(/\r?\n/)[0].slice(0, 60) || `${getCategoryTitle(type)} by ${author}`);
                    const subtitle = (isCatalogPostType && itemSubtitle) ? itemSubtitle : getCategoryTitle(type);
                    const desc = (isCatalogPostType && itemDesc) ? itemDesc : (text || 'No description added.');
                    const image = mediaUrl || listing.querySelector('.item-card-img').src;
                    syncBusinessListingEdit(listing, type, title, subtitle, desc, image, false);
                    const existingListingId = listing.dataset.businessListingId || '';
                    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(existingListingId)) {
                        void fetch('/api/business/catalog', {
                            method: 'PUT',
                            credentials: 'include',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                id: existingListingId,
                                item_type: type,
                                title,
                                subtitle,
                                description: desc,
                                image_url: image
                            })
                        }).catch(() => {});
                    }
                }
            } else {
                const allSelectedTypes = [type, ...selectedExtraPostTypes.filter(t => t && t !== type)];
                const feedContainer = document.getElementById('socialFeed');
                const dbContent = richHtml
                    ? (richBg && richBg.toLowerCase() !== '#ffffff'
                        ? `<div class="infinity-rich-post" style="background-color:${richBg}; padding:10px; border-radius:8px; color:#111;">${richHtml}</div>`
                        : richHtml)
                    : text;

                const defaultCatalogImages = {
                    product: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=500&q=80',
                    service: 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=500&q=80',
                    vacancy: 'https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=500&q=80'
                };
                let activeCatalogUid = null;
                try {
                    const ud = JSON.parse(localStorage.getItem('userData') || 'null');
                    if (ud?.profile?.id) activeCatalogUid = String(ud.profile.id);
                } catch {}
                if (!activeCatalogUid && typeof getBusinessCatalogUserId === 'function') {
                    activeCatalogUid = getBusinessCatalogUserId();
                }

                const isImageCapableType = !['text', 'video', 'audio', 'file'].includes(type);
                const mediaUrlsToPublish = (isImageCapableType && newPostUploadedImageUrls.length > 0)
                    ? newPostUploadedImageUrls.slice()
                    : [mediaUrl || null];

                const savePromises = [];
                mediaUrlsToPublish.forEach((eachMediaUrl) => {
                    const currentMediaUrl = eachMediaUrl || '';
                    const activeAvatarTag = String(chosenAvatarTag || selectedPublishAvatarTag || '@AVATAR').trim() || '@AVATAR';
                    const newCard = buildSocialPostCard(type, author, text, currentMediaUrl, type === 'service' ? {
                        service_initial_min_price: serviceInitialMinNum,
                        service_initial_max_price: serviceInitialMaxNum,
                        service_final_min_price: serviceFinalMinNum,
                        service_final_max_price: serviceFinalMaxNum,
                        service_initial_price: serviceInitialNum,
                        service_final_price: serviceFinalNum,
                        service_category: serviceCategoryVal,
                        service_rating: serviceRatingNum
                    } : null);
                    newCard.dataset.avatarTag = activeAvatarTag;
                    if (selectedAuthorId) newCard.dataset.authorId = selectedAuthorId;
                    if (selectedAuthorType) newCard.dataset.authorAccountType = selectedAuthorType;
                    newCard.dataset.authorUsername = String(author || '').replace(/^(?:♾️|♾|∞|@)+/u, '').trim().toLowerCase();
                    const avHandleEl = newCard.querySelector('.post-avatar-handle');
                    if (avHandleEl) avHandleEl.textContent = activeAvatarTag;
                    newCard.dataset.types = allSelectedTypes.join(',');
                    const h4El = newCard.querySelector('.post-author-info h4');
                    if (h4El && allSelectedTypes.length > 1) {
                        const tagsHtml = allSelectedTypes.map(t => `<span style="font-size:0.7rem;color:#00f0ff;">#${escapeHtml(t)}</span>`).join(' ');
                        h4El.innerHTML = `${escapeHtml(author)} ${tagsHtml}`;
                    }
                    if (richHtml) {
                        const postTextEl = newCard.querySelector('.post-text');
                        if (postTextEl) {
                            postTextEl.innerHTML = richHtml;
                            if (richBg && richBg.toLowerCase() !== '#ffffff') {
                                postTextEl.style.backgroundColor = richBg;
                                postTextEl.style.padding = '10px';
                                postTextEl.style.color = '#111';
                            }
                        }
                    }
                    if (scheduledPostIso) {
                        newCard.dataset.scheduledAt = scheduledPostIso;
                    } else {
                        feedContainer.prepend(newCard);
                        if (typeof window.syncOptimisticPostToProfileFeeds === 'function') {
                            window.syncOptimisticPostToProfileFeeds(newCard);
                        }
                    }

                    if (isCatalogPostType) {
                        newCard.dataset.itemTitle = itemTitle;
                        newCard.dataset.itemSubtitle = itemSubtitle;
                        newCard.dataset.itemDescription = itemDesc;
                        if (productInitialNum !== null && Number.isFinite(productInitialNum)) newCard.dataset.productInitialPrice = String(productInitialNum);
                        if (productFinalNum !== null && Number.isFinite(productFinalNum)) newCard.dataset.productFinalPrice = String(productFinalNum);
                        if (productOfferPct !== null && Number.isFinite(productOfferPct)) newCard.dataset.productOfferPercentage = String(productOfferPct);
                        if (productCategoryVal) newCard.dataset.productCategory = productCategoryVal;
                        if (productRatingNum !== null && Number.isFinite(productRatingNum)) newCard.dataset.productRating = String(productRatingNum);
                        if (serviceInitialNum !== null && Number.isFinite(serviceInitialNum)) newCard.dataset.serviceInitialPrice = String(serviceInitialNum);
                        if (serviceFinalNum !== null && Number.isFinite(serviceFinalNum)) newCard.dataset.serviceFinalPrice = String(serviceFinalNum);
                        if (serviceInitialMinNum !== null && Number.isFinite(serviceInitialMinNum)) newCard.dataset.serviceInitialMinPrice = String(serviceInitialMinNum);
                        if (serviceInitialMaxNum !== null && Number.isFinite(serviceInitialMaxNum)) newCard.dataset.serviceInitialMaxPrice = String(serviceInitialMaxNum);
                        if (serviceFinalMinNum !== null && Number.isFinite(serviceFinalMinNum)) newCard.dataset.serviceFinalMinPrice = String(serviceFinalMinNum);
                        if (serviceFinalMaxNum !== null && Number.isFinite(serviceFinalMaxNum)) newCard.dataset.serviceFinalMaxPrice = String(serviceFinalMaxNum);
                        if (serviceCategoryVal) newCard.dataset.serviceCategory = serviceCategoryVal;
                        if (serviceRatingNum !== null && Number.isFinite(serviceRatingNum)) newCard.dataset.serviceRating = String(serviceRatingNum);
                    }
                    allSelectedTypes.forEach((eachType) => {
                        if (['service', 'product', 'vacancy'].includes(eachType)) {
                            const title = (isCatalogPostType && itemTitle) ? itemTitle : (text.split(/\r?\n/)[0].slice(0, 60) || getCategoryTitle(eachType));
                            const subtitle = (isCatalogPostType && itemSubtitle) ? itemSubtitle : getCategoryTitle(eachType);
                            const desc = (isCatalogPostType && itemDesc) ? itemDesc : (text || 'No description added.');
                            const finalImage = currentMediaUrl || defaultCatalogImages[eachType] || defaultCatalogImages.product;
                            const tempListingId = addBusinessListing(eachType, title, subtitle, desc, finalImage);
                            newCard.dataset.businessListingId = tempListingId;
                            void fetch('/api/business/catalog', {
                                method: 'POST',
                                credentials: 'include',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    user_id: activeCatalogUid,
                                    item_type: eachType,
                                    title,
                                    subtitle,
                                    description: desc,
                                    image_url: finalImage
                                })
                            }).then(res => res.ok ? res.json().catch(() => ({})) : null)
                              .then(json => {
                                  const dbId = json?.data?.id;
                                  if (!dbId) return;
                                  newCard.dataset.businessListingId = dbId;
                                  document.querySelectorAll(`.item-card[data-business-listing-id="${tempListingId}"]`).forEach(el => {
                                      el.dataset.businessListingId = dbId;
                                  });
                              })
                              .catch(() => {});
                        }
                    });

                    savePromises.push(savePostCardToDatabase(newCard, allSelectedTypes, dbContent, currentMediaUrl || null));
                });

                void Promise.all(savePromises).then(() => {
                    if (scheduledPostIso) {
                        const _sdt = new Date(scheduledPostIso);
                        const _sLabel = Number.isFinite(_sdt.getTime())
                            ? _sdt.toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
                            : scheduledPostIso;
                        alert('Post scheduled for ' + _sLabel);
                        return;
                    }
                    if (typeof window.renderDbFeedInto === 'function') {
                        void window.renderDbFeedInto('visitorFeed', 'mine');
                        void window.renderDbFeedInto('userFeed', 'mine');
                    }
                });
            }

            activeView = 'home';
            isMarketOpen = false;
            isJobsOpen = false;
            document.getElementById('marketMatrixPage').style.display = 'none';
            const _jp = document.getElementById('jobsMatrixPage'); if (_jp) _jp.style.display = 'none';
            document.getElementById('visitorFeedPage').style.display = 'none';
            document.getElementById('spaceCategoryHeader').style.display = 'none';
            document.getElementById('spaceCategoryEmpty')?.remove();
            document.getElementById('socialMediaPage').style.display = 'flex';
            document.getElementById('userProfilePage').style.display = 'none';
            const _spClose = document.getElementById('studentProfilePage'); if (_spClose) _spClose.style.display = 'none';
            (document.getElementById('personalProfilePage') || { style: {} }).style.display = 'none';
            document.getElementById('socialFeed').classList.remove('matrix-grid');
            document.getElementById('socialFeed').querySelectorAll('.social-post-card').forEach(post => post.style.display = 'flex');
            document.getElementById('socialFeed').style.display = 'flex';
            document.getElementById('mainHeader').classList.remove('hidden');
            document.querySelector('.fixed-footer').style.display = 'flex';

            editingSocialPostCard = null;
            document.getElementById('newPostType').disabled = false;
            setPublishPostButtonMode('create');
            textEl.value = '';
            delete textEl.dataset.richHtml;
            delete textEl.dataset.richBg;
            document.getElementById('newPostMediaUrl').value = '';
            const _imgFile = document.getElementById('newPostImageFile');
            const _imgPreview = document.getElementById('newPostImagePreview');
            if (_imgFile) _imgFile.value = '';
            if (_imgPreview) { _imgPreview.style.display = 'none'; _imgPreview.innerHTML = ''; }
            closePostCreatorModal();
            const _aiOv = document.getElementById('allInfoHubOverlay');
            if (_aiOv && _aiOv.style.display !== 'none') {
                const bizUid = typeof getBusinessCatalogUserId === 'function' ? getBusinessCatalogUserId() : '';
                if (typeof renderBusinessAllItemsProductFeed === 'function') void renderBusinessAllItemsProductFeed(bizUid);
                if (typeof renderBusinessAllItemsServiceFeed === 'function') void renderBusinessAllItemsServiceFeed(bizUid);
            }
            window.scrollTo(0, 0);
        }

        // ── PRODUCTS HUB INTEGRATION SCRIPT ──
        let productUploadedImgUrl = '';
        let currentEditingProductCard = null;

        function escapeHtml(value) {
            const element = document.createElement('span');
            element.textContent = String(value);
            return element.innerHTML;
        }

        let activeProductHubCategory = 'all';

        function selectProductHubCategory(category, btnEl) {
            activeProductHubCategory = String(category || 'all').trim().toLowerCase() || 'all';
            document.querySelectorAll('#productHubCategoryBar .product-hub-cat-btn').forEach(btn => {
                const isMatch = btn === btnEl || String(btn.dataset.category || '').toLowerCase() === activeProductHubCategory;
                btn.classList.toggle('active', isMatch);
            });
            filterProductItems();
        }
        window.selectProductHubCategory = selectProductHubCategory;

        async function renderProductHubFeed() {
            const hubFeed = document.getElementById('productHubFeed');
            if (!hubFeed) return;
            if (!window.__infinityPendingFeeds) window.__infinityPendingFeeds = new Set();
            window.__infinityPendingFeeds.add('productHubFeed');
            if (typeof window.checkActiveFeedShimmer === 'function') window.checkActiveFeedShimmer();
            try {

            const seenIds = new Set();
            const frag = document.createDocumentFragment();

            // Include any local/home-feed product cards already rendered in #socialFeed
            const socialFeed = document.getElementById('socialFeed');
            const localCards = socialFeed
                ? Array.from(socialFeed.querySelectorAll('.social-post-card.product-post-card:not(.service-post-card)'))
                : [];

            if (window.__infinityCache && window.__infinityCache.allHomeLoaded && typeof buildDbPostCard === 'function') {
                window.__infinityCache.productPosts.forEach(post => {
                    const typeTokens = [
                        ...String(post?.type || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean),
                        ...(Array.isArray(post?.types) ? post.types.map(t => String(t).toLowerCase().trim()).filter(Boolean) : [])
                    ];
                    if (!typeTokens.includes('product')) return;
                    if (post && post.id) seenIds.add(String(post.id));
                    const card = buildDbPostCard(post);
                    syncFeedProductCardSelection(card);
                    frag.appendChild(card);
                });
            } else {
                try {
                    const res = await fetch('/api/posts/feed?feed_type=home&post_type=product&limit=all', {
                        credentials: 'include',
                        cache: 'no-store'
                    });
                    if (res.ok) {
                        const json = await res.json();
                        if (json && json.success && Array.isArray(json.data) && typeof buildDbPostCard === 'function') {
                            json.data.forEach(post => {
                                if (post && post.id) seenIds.add(String(post.id));
                                const card = buildDbPostCard(post);
                                syncFeedProductCardSelection(card);
                                frag.appendChild(card);
                            });
                        }
                    }
                } catch (err) {
                    console.warn('Could not load product posts for Product Hub:', err);
                }
            }

            localCards.forEach(srcCard => {
                const pid = String(srcCard.dataset.postId || '').trim();
                if (pid && seenIds.has(pid)) return;
                if (pid) seenIds.add(pid);
                const clone = srcCard.cloneNode(true);
                syncFeedProductCardSelection(clone);
                frag.appendChild(clone);
            });

            hubFeed.replaceChildren(frag);
            filterProductItems();
            } finally {
                if (window.__infinityPendingFeeds) window.__infinityPendingFeeds.delete('productHubFeed');
                if (typeof window.checkActiveFeedShimmer === 'function') window.checkActiveFeedShimmer();
            }
        }
        window.renderProductHubFeed = renderProductHubFeed;

        function openProductHub() {
            document.getElementById('productHubOverlay').style.display = 'block';
            document.getElementById('marketMatrixPage').style.display = 'none';
            window.scrollTo(0, 0);
            void renderProductHubFeed();
            if (typeof window.checkActiveFeedShimmer === 'function') window.checkActiveFeedShimmer();
        }

        function closeProductHub() {
            document.getElementById('productHubOverlay').style.display = 'none';
            document.getElementById('marketMatrixPage').style.display = 'flex';
            if (typeof window.checkActiveFeedShimmer === 'function') window.checkActiveFeedShimmer();
        }

        function handleTopAddButtonClick() {
            currentEditingProductCard = null;
            productUploadedImgUrl = '';

            const titleText = document.getElementById('product-modal-title-text');
            const submitBtn = document.getElementById('product-modal-submit-btn');
            const container = document.getElementById('product-dynamic-form-fields');

            submitBtn.innerText = 'Add Product';
            titleText.innerText = 'Add New Product';

            container.innerHTML = `
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85font; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Product Name / Title</label>
                <input type="text" id="p-field-1" placeholder="Enter product name..." style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;">
            </div>
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85font; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Cost Value Only (e.g. 4,500)</label>
                <input type="text" id="p-field-2" placeholder="4,500" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;">
            </div>
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85font; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Description</label>
                <textarea id="p-field-3" rows="3" placeholder="Enter product details..." style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;"></textarea>
            </div>
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85font; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Upload Image (Optional)</label>
                <input type="file" accept="image/*" onchange="handleProductImageUpload(event)" style="width:100%; color:#fff;">
            </div>
        `;

            document.getElementById('product-add-modal').style.display = 'flex';
        }

        async function handleProductImageUpload(event) {
            const file = event.target.files[0];
            if (!file) return;
            productUploadedImgUrl = await window.uploadImageToImgBB(file, 'works');
        }

        function closeProductAddModal() {
            document.getElementById('product-add-modal').style.display = 'none';
        }

        function submitNewProductItem() {
            const val1 = document.getElementById('p-field-1').value.trim();
            const val2 = document.getElementById('p-field-2').value.trim();
            const val3 = document.getElementById('p-field-3').value.trim();

            if (!val1) {
                alert('Please fill out the product name.');
                return;
            }

            const title = val1;
            const costVal = val2 ? val2 : 'COST';
            const sub = `Product • ₹${costVal}`;
            const desc = val3 || 'No description added.';
            const defaultImg = 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=500&q=80';
            const img = productUploadedImgUrl || defaultImg;

            if (currentEditingProductCard) {
                currentEditingProductCard.setAttribute('data-title', title.toLowerCase());
                currentEditingProductCard.querySelector('.item-title').innerText = title;
                currentEditingProductCard.querySelector('.item-sub').innerText = sub;
                if (productUploadedImgUrl) {
                    currentEditingProductCard.querySelector('.item-card-img').src = productUploadedImgUrl;
                }
                currentEditingProductCard.onclick = function() {
                    openItemDetails(title, sub, desc, productUploadedImgUrl || currentEditingProductCard.querySelector('.item-card-img').src);
                };
                syncBusinessListingEdit(currentEditingProductCard, 'product', title, sub, desc, productUploadedImgUrl || currentEditingProductCard.querySelector('.item-card-img').src);
            } else {
                addBusinessListing('product', title, sub, desc, img);
            }

            closeProductAddModal();
            filterProductItems();
        }

        function openEditCardModal(e, btn) {
            e.stopPropagation();
            currentEditingProductCard = btn.closest('.item-card');

            const titleText = document.getElementById('product-modal-title-text');
            const submitBtn = document.getElementById('product-modal-submit-btn');
            const container = document.getElementById('product-dynamic-form-fields');

            titleText.innerText = 'Edit Product';
            submitBtn.innerText = 'Save Changes';

            const currentTitle = currentEditingProductCard.querySelector('.item-title').innerText;
            const currentSub = currentEditingProductCard.querySelector('.item-sub').innerText;

            let currentCostVal = currentSub.replace(/^Product • ₹/i, '');
            if (currentCostVal === 'COST') currentCostVal = '';

            const currentImg = currentEditingProductCard.querySelector('.item-card-img').src;
            productUploadedImgUrl = currentImg;

            container.innerHTML = `
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85font; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Product Name</label>
                <input type="text" id="p-field-1" value="${escapeHtml(currentTitle)}" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;">
            </div>
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85font; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Cost Value Only (e.g. 4,500)</label>
                <input type="text" id="p-field-2" value="${escapeHtml(currentCostVal)}" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;">
            </div>
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85font; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Description</label>
                <textarea id="p-field-3" rows="3" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;">${escapeHtml(currentEditingProductCard.dataset.description || 'Update details...')}</textarea>
            </div>
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85font; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Replace Image (Optional)</label>
                <input type="file" accept="image/*" onchange="handleProductImageUpload(event)" style="width:100%; color:#fff;">
            </div>
        `;

            document.getElementById('product-add-modal').style.display = 'flex';
        }

        function openItemDetails(title, sub, description, imgUrl = '') {
            document.getElementById('product-detail-item-title').innerText = title;
            document.getElementById('product-detail-item-sub').innerText = sub;
            document.getElementById('product-detail-item-desc').innerText = description;
            const imgContainer = document.getElementById('product-detail-img-container');
            const imgElement = document.getElementById('product-detail-item-img');

            if (imgUrl) {
                imgElement.src = imgUrl;
                imgContainer.style.display = 'block';
            } else {
                imgContainer.style.display = 'none';
            }

            document.getElementById('product-item-detail-page').style.display = 'block';
        }

        function closeProductItemDetails() {
            document.getElementById('product-item-detail-page').style.display = 'none';
        }

        function productCardMatchesHubCategory(card, categoryKey) {
            if (!categoryKey || categoryKey === 'all') return true;
            const frame = card.querySelector('.product-feed-rainbow-frame');
            const catElText = (frame?.querySelector('.product-feed-category')?.textContent || '').toLowerCase().trim();
            const dsCat = (card.dataset.productCategory || '').toLowerCase().trim();
            const titleText = (frame?.querySelector('.product-feed-title')?.textContent || '').toLowerCase();
            const descText = (frame?.dataset?.productDesc || '').toLowerCase();
            const haystack = `${dsCat} ${catElText} ${titleText} ${descText}`;

            const aliases = {
                jewellery: ['jewellery', 'jewelry', 'gold', 'silver', 'ring', 'necklace', 'bangle', 'earring', 'chain', 'bracelet'],
                home: ['home', 'kitchen', 'furniture', 'decor', 'lamp', 'appliance'],
                medicine: ['medicine', 'medicines', 'pharmacy', 'tablet', 'syrup', 'medical', 'health', 'capsule'],
                tiffin: ['tiffin', 'breakfast', 'idli', 'dosa', 'vada', 'puri', 'upma', 'meal', 'lunch', 'dinner'],
                sweets: ['sweet', 'sweets', 'laddu', 'gulab', 'jamun', 'mithai', 'dessert', 'cake'],
                collections: ['collection', 'collections', 'combo', 'set', 'bundle', 'gift']
            };
            const keywords = aliases[categoryKey] || [categoryKey];
            return keywords.some(kw => haystack.includes(kw));
        }


        window.toggleHubMatrixView = function (kind) {
            const feedEl = document.getElementById(kind === 'service' ? 'serviceHubFeed' : 'productHubFeed');
            const btnEl = document.getElementById(kind === 'service' ? 'serviceHubFlipBtn' : 'productHubFlipBtn');
            const catBarEl = document.getElementById(kind === 'service' ? 'serviceHubCategoryBar' : 'productHubCategoryBar');
            if (!feedEl) return;
            const isGrid = feedEl.classList.toggle('matrix-grid');
            if (catBarEl) {
                catBarEl.style.display = isGrid ? 'none' : 'flex';
            }
            if (btnEl) {
                btnEl.style.borderColor = isGrid ? '#00f0ff' : '#333';
                btnEl.style.boxShadow = isGrid ? '0 0 10px rgba(0, 240, 255, 0.45)' : 'none';
            }
            if (isGrid && typeof bindMatrixClickHandlers === 'function') {
                bindMatrixClickHandlers(feedEl);
            }
            if (kind === 'service' && typeof filterServiceItems === 'function') {
                filterServiceItems();
            } else if (kind !== 'service' && typeof filterProductItems === 'function') {
                filterProductItems();
            }
        };

        function filterProductItems() {
            const inputEl = document.getElementById('product-search-input');
            const query = (inputEl ? inputEl.value : '').toLowerCase().trim();
            const hubCards = document.querySelectorAll('#productHubFeed .social-post-card');
            let visibleCount = 0;

            hubCards.forEach(card => {
                const frame = card.querySelector('.product-feed-rainbow-frame');
                const titleText = (frame?.querySelector('.product-feed-title')?.textContent || '').toLowerCase();
                const catText = (frame?.querySelector('.product-feed-category')?.textContent || '').toLowerCase();
                const descText = (frame?.dataset?.productDesc || '').toLowerCase();
                const authorText = (card.dataset.postAuthor || card.querySelector('.post-author-info h4')?.textContent || '').toLowerCase();
                const haystack = `${titleText} ${catText} ${descText} ${authorText}`;

                const matchesSearch = !query || haystack.includes(query);
                const matchesCategory = productCardMatchesHubCategory(card, activeProductHubCategory);
                const isGridMode = Boolean(card.closest('.social-feed.matrix-grid'));
                const hasRealMedia = Boolean(card.querySelector('.post-media-container img, .post-media-container video'));
                const show = matchesSearch && matchesCategory && (!isGridMode || hasRealMedia);
                card.style.display = show ? 'flex' : 'none';
                if (show) visibleCount += 1;
                syncFeedProductCardSelection(card);
            });

            const emptyEl = document.getElementById('productHubEmptyState');
            if (emptyEl) {
                emptyEl.style.display = visibleCount === 0 ? 'block' : 'none';
            }

            document.querySelectorAll('#all-product-list .item-card').forEach(card => {
                const titleAttr = (card.getAttribute('data-title') || '').toLowerCase();
                const textTitle = (card.querySelector('.item-title')?.textContent || '').toLowerCase();
                const textSub = (card.querySelector('.item-sub')?.textContent || '').toLowerCase();
                const haystack = `${titleAttr} ${textTitle} ${textSub}`;
                card.style.display = (!query || haystack.includes(query)) ? 'flex' : 'none';
                if (typeof applyProductCardCartVisual === 'function') {
                    applyProductCardCartVisual(card);
                }
            });
        }

        // ── PRODUCT CART & CASH ON DELIVERY ORDER FLOW ──
        const productCartState = Object.create(null);

        function getProductCardKey(card) {
            if (!card) return '';
            if (card.dataset.productKey) return card.dataset.productKey;
            if (card.dataset.businessListingId) return card.dataset.businessListingId;
            const t = (card.querySelector('.item-title')?.textContent || 'item').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
            return `prod-${t}`;
        }

        function parseProductUnitPrice(subtitle) {
            const cleaned = String(subtitle || '').replace(/,/g, '');
            const m = cleaned.match(/₹\s*(\d+(?:\.\d+)?)/);
            if (m) return Number(m[1]) || 0;
            const m2 = cleaned.match(/(\d+(?:\.\d+)?)/);
            return m2 ? (Number(m2[1]) || 0) : 0;
        }

        function applyProductCardCartVisual(card) {
            if (!card) return;
            const key = getProductCardKey(card);
            const entry = productCartState[key];
            const qty = entry ? Number(entry.quantity) || 0 : 0;
            const isSelected = qty > 0;
            const tickBtn = card.querySelector('.product-select-tick');
            const badge = card.querySelector('.product-qty-badge');

            card.style.borderColor = isSelected ? '#22c55e' : '#2e2e38';
            if (tickBtn) {
                if (isSelected) {
                    tickBtn.style.background = '#16a34a';
                    tickBtn.style.borderColor = '#22c55e';
                    tickBtn.style.color = '#ffffff';
                    tickBtn.innerHTML = '<i class="fa-solid fa-check"></i>';
                } else {
                    tickBtn.style.background = 'rgba(0,0,0,0.45)';
                    tickBtn.style.borderColor = 'rgba(255,255,255,0.45)';
                    tickBtn.style.color = 'transparent';
                    tickBtn.innerHTML = '';
                }
            }
            if (badge) {
                badge.textContent = String(qty);
                badge.style.display = isSelected ? 'inline-flex' : 'none';
            }
        }

        function updateProductCartBadge() {
            const totalQty = Object.values(productCartState).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
            ['productCartBadgeCount', 'allInfoCartBadgeCount'].forEach(id => {
                const badge = document.getElementById(id);
                if (!badge) return;
                badge.textContent = String(totalQty);
                badge.style.display = totalQty > 0 ? 'flex' : 'none';
            });
        }

        function buildProductCartPayloadFromCard(card, qty) {
            const key = getProductCardKey(card);
            return {
                key,
                id: card.dataset.businessListingId || key,
                title: card.querySelector('.item-title')?.textContent?.trim() || 'Product',
                subtitle: card.querySelector('.item-sub')?.textContent?.trim() || '',
                description: card.dataset.description || '',
                image_url: card.querySelector('.item-card-img')?.src || '',
                quantity: qty
            };
        }

        function toggleProductCardSelection(e, btn) {
            if (e) e.stopPropagation();
            const card = btn ? btn.closest('.item-card') : null;
            if (!card) return;
            const key = getProductCardKey(card);
            if (productCartState[key] && productCartState[key].quantity > 0) {
                delete productCartState[key];
            } else {
                productCartState[key] = buildProductCartPayloadFromCard(card, 1);
            }
            applyProductCardCartVisual(card);
            updateProductCartBadge();
        }

        function incrementProductCardQty(e, btn) {
            if (e) e.stopPropagation();
            const card = btn ? btn.closest('.item-card') : null;
            if (!card) return;
            const key = getProductCardKey(card);
            const currentQty = productCartState[key] ? (Number(productCartState[key].quantity) || 0) : 0;
            productCartState[key] = buildProductCartPayloadFromCard(card, currentQty + 1);
            applyProductCardCartVisual(card);
            updateProductCartBadge();
        }

        function renderOrderConfirmationItems() {
            const listEl = document.getElementById('orderConfirmItemsList');
            const summaryBadge = document.getElementById('orderConfirmSummaryBadge');
            const totalAmountEl = document.getElementById('orderConfirmTotalAmount');
            if (!listEl) return;

            const items = Object.values(productCartState).filter(i => (Number(i.quantity) || 0) > 0);
            const totalQty = items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
            const totalAmount = items.reduce((s, i) => s + parseProductUnitPrice(i.subtitle) * (Number(i.quantity) || 0), 0);

            if (summaryBadge) summaryBadge.textContent = `${totalQty} item${totalQty === 1 ? '' : 's'}`;
            if (totalAmountEl) totalAmountEl.textContent = totalAmount > 0 ? `₹${totalAmount.toLocaleString('en-IN')}` : 'COD';

            if (items.length === 0) {
                listEl.innerHTML = '<div style="text-align:center; padding: 18px; color:#8888a0; font-size:0.88rem;">No items selected. Go back and select products using the tick or + button.</div>';
                return;
            }

            listEl.innerHTML = items.map(item => `
                <div style="display:flex; align-items:center; gap:10px; background:#121318; border:1px solid #262936; border-radius:10px; padding:10px;">
                    <img src="${escapeHtml(item.image_url || '')}" alt="${escapeHtml(item.title)}" style="width:48px; height:48px; object-fit:cover; border-radius:8px; flex-shrink:0;" />
                    <div style="flex:1; min-width:0;">
                        <div style="font-weight:700; font-size:0.9rem; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(item.title)}</div>
                        <div style="font-size:0.78rem; color:#4ade80; margin-top:2px;">${escapeHtml(item.subtitle)}</div>
                    </div>
                    <div style="display:flex; align-items:center; gap:6px;">
                        <button type="button" onclick="adjustOrderItemQty('${escapeHtml(item.key)}', -1)" style="width:26px; height:26px; border-radius:6px; border:1px solid #333848; background:#1e2029; color:#fff; font-weight:700; cursor:pointer;">-</button>
                        <span style="min-width:20px; text-align:center; font-weight:800; font-size:0.88rem; color:#fff;">${Number(item.quantity)}</span>
                        <button type="button" onclick="adjustOrderItemQty('${escapeHtml(item.key)}', 1)" style="width:26px; height:26px; border-radius:6px; border:1px solid #22c55e; background:#143321; color:#4ade80; font-weight:700; cursor:pointer;">+</button>
                    </div>
                </div>
            `).join('');
        }

        function adjustOrderItemQty(key, delta) {
            const item = productCartState[key];
            if (!item) return;
            const nextQty = (Number(item.quantity) || 0) + delta;
            if (nextQty <= 0) {
                delete productCartState[key];
            } else {
                item.quantity = nextQty;
            }
            document.querySelectorAll('#all-product-list .item-card').forEach(card => {
                if (getProductCardKey(card) === key) applyProductCardCartVisual(card);
            });
            updateProductCartBadge();
            renderOrderConfirmationItems();
        }

        async function prefillOrderCustomerDetails() {
            const nameEl = document.getElementById('orderCustomerName');
            const addrEl = document.getElementById('orderDeliveryAddress');
            const phoneEl = document.getElementById('orderCustomerPhone');
            try {
                const ud = JSON.parse(localStorage.getItem('userData') || 'null');
                const prof = ud?.profile || {};
                if (nameEl && !nameEl.value.trim()) {
                    nameEl.value = prof.full_name || prof.display_name || prof.username || '';
                }
                const uid = prof.id ? String(prof.id) : '';
                if (uid && ((addrEl && !addrEl.value.trim()) || (phoneEl && !phoneEl.value.trim()))) {
                    const res = await fetch('/api/profile/contact?user_id=' + encodeURIComponent(uid), { credentials: 'include', cache: 'no-store' });
                    if (res.ok) {
                        const json = await res.json();
                        if (json?.success && json.data) {
                            if (phoneEl && !phoneEl.value.trim() && json.data.contact_phone) phoneEl.value = json.data.contact_phone;
                            if (addrEl && !addrEl.value.trim() && json.data.contact_location) addrEl.value = json.data.contact_location;
                        }
                    }
                }
            } catch {}
        }

        function openOrderConfirmationPage() {
            const items = Object.values(productCartState).filter(i => (Number(i.quantity) || 0) > 0);
            if (items.length === 0) {
                alert('Please select at least one product using the tick mark or + button.');
                return;
            }
            const statusEl = document.getElementById('orderConfirmStatus');
            if (statusEl) {
                statusEl.style.display = 'none';
                statusEl.textContent = '';
            }
            renderOrderConfirmationItems();
            void prefillOrderCustomerDetails();
            const overlay = document.getElementById('orderConfirmationOverlay');
            if (overlay) overlay.style.display = 'block';
        }

        function closeOrderConfirmationPage() {
            const overlay = document.getElementById('orderConfirmationOverlay');
            if (overlay) overlay.style.display = 'none';
        }

        async function submitProductOrder() {
            const items = Object.values(productCartState).filter(i => (Number(i.quantity) || 0) > 0);
            const nameEl = document.getElementById('orderCustomerName');
            const addrEl = document.getElementById('orderDeliveryAddress');
            const phoneEl = document.getElementById('orderCustomerPhone');
            const statusEl = document.getElementById('orderConfirmStatus');
            const submitBtn = document.getElementById('confirmOrderSubmitBtn');

            const customerName = nameEl ? nameEl.value.trim() : '';
            const deliveryAddress = addrEl ? addrEl.value.trim() : '';
            const phoneNumber = phoneEl ? phoneEl.value.trim() : '';

            if (items.length === 0) {
                alert('Please select at least one product.');
                return;
            }
            if (!customerName || !deliveryAddress || !phoneNumber) {
                if (statusEl) {
                    statusEl.style.display = 'block';
                    statusEl.style.background = 'rgba(239, 68, 68, 0.14)';
                    statusEl.style.border = '1px solid rgba(239, 68, 68, 0.45)';
                    statusEl.style.color = '#fca5a5';
                    statusEl.textContent = 'Please fill in Name, Delivery Address, and Phone Number.';
                }
                return;
            }

            let buyerUserId = null;
            try {
                const ud = JSON.parse(localStorage.getItem('userData') || 'null');
                if (ud?.profile?.id) buyerUserId = String(ud.profile.id);
            } catch {}

            const totalAmount = items.reduce((s, i) => s + parseProductUnitPrice(i.subtitle) * (Number(i.quantity) || 0), 0);

            if (submitBtn) submitBtn.disabled = true;
            try {
                const res = await fetch('/api/orders', {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        buyer_user_id: buyerUserId,
                        customer_name: customerName,
                        delivery_address: deliveryAddress,
                        phone_number: phoneNumber,
                        payment_method: 'CASH ON DELIVARY',
                        items,
                        total_amount: totalAmount
                    })
                });
                const json = await res.json().catch(() => ({}));
                if (!res.ok || !json?.success) {
                    throw new Error(json?.error?.message || 'Could not save order.');
                }

                const itemsLines = items.map(i => `• ${i.title} × ${i.quantity}`).join('\n');
                const whatsappMsg = `Could you please confirm the order?\n\nCustomer: ${customerName}\nPhone: ${phoneNumber}\nDelivery Address: ${deliveryAddress}\nPayment: CASH ON DELIVARY\nItems:\n${itemsLines}`;
                const targetPhone = String(json.business_phone || '').replace(/\D/g, '');
                const waUrl = targetPhone
                    ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(whatsappMsg)}`
                    : `https://wa.me/?text=${encodeURIComponent(whatsappMsg)}`;

                alert('Could you please confirm the order?');
                notifyBookingsAndPaymentsUpdated();
                window.open(waUrl, '_blank', 'noopener,noreferrer');

                Object.keys(productCartState).forEach(k => delete productCartState[k]);
                document.querySelectorAll('#all-product-list .item-card').forEach(card => applyProductCardCartVisual(card));
                document.querySelectorAll('.social-post-card.product-post-card').forEach(card => syncFeedProductCardSelection(card));
                updateProductCartBadge();
                closeOrderConfirmationPage();
            } catch (err) {
                if (statusEl) {
                    statusEl.style.display = 'block';
                    statusEl.style.background = 'rgba(239, 68, 68, 0.14)';
                    statusEl.style.border = '1px solid rgba(239, 68, 68, 0.45)';
                    statusEl.style.color = '#fca5a5';
                    statusEl.textContent = err?.message || 'Order failed. Please try again.';
                }
            } finally {
                if (submitBtn) submitBtn.disabled = false;
            }
        }

        window.toggleProductCardSelection = toggleProductCardSelection;
        window.incrementProductCardQty = incrementProductCardQty;
        window.openOrderConfirmationPage = openOrderConfirmationPage;
        window.closeOrderConfirmationPage = closeOrderConfirmationPage;
        window.adjustOrderItemQty = adjustOrderItemQty;
        window.submitProductOrder = submitProductOrder;

        // ── SERVICES HUB INTEGRATION SCRIPT ──
        let serviceUploadedImgUrl = '';
        let currentEditingServiceCard = null;

        let activeServiceHubCategory = 'all';

        function selectServiceHubCategory(category, btnEl) {
            activeServiceHubCategory = String(category || 'all').trim().toLowerCase() || 'all';
            document.querySelectorAll('#serviceHubCategoryBar .product-hub-cat-btn').forEach(btn => {
                const isMatch = btn === btnEl || String(btn.dataset.category || '').toLowerCase() === activeServiceHubCategory;
                btn.classList.toggle('active', isMatch);
            });
            filterServiceItems();
        }
        window.selectServiceHubCategory = selectServiceHubCategory;

        async function renderServiceHubFeed() {
            const hubFeed = document.getElementById('serviceHubFeed');
            if (!hubFeed) return;
            if (!window.__infinityPendingFeeds) window.__infinityPendingFeeds = new Set();
            window.__infinityPendingFeeds.add('serviceHubFeed');
            if (typeof window.checkActiveFeedShimmer === 'function') window.checkActiveFeedShimmer();
            try {
            const seenIds = new Set();
            const frag = document.createDocumentFragment();
            const socialFeed = document.getElementById('socialFeed');
            const localCards = socialFeed ? Array.from(socialFeed.querySelectorAll('.social-post-card.service-post-card')) : [];

            if (window.__infinityCache && window.__infinityCache.allHomeLoaded && typeof buildDbPostCard === 'function') {
                window.__infinityCache.servicePosts.forEach(post => {
                    if (post && post.id) seenIds.add(String(post.id));
                    const card = buildDbPostCard(post);
                    syncFeedProductCardSelection(card);
                    frag.appendChild(card);
                });
            } else {
                try {
                    const res = await fetch('/api/posts/feed?feed_type=home&post_type=service&limit=all', {
                        credentials: 'include',
                        cache: 'no-store'
                    });
                    if (res.ok) {
                        const json = await res.json();
                        if (json && json.success && Array.isArray(json.data) && typeof buildDbPostCard === 'function') {
                            json.data.forEach(post => {
                                if (post && post.id) seenIds.add(String(post.id));
                                const card = buildDbPostCard(post);
                                syncFeedProductCardSelection(card);
                                frag.appendChild(card);
                            });
                        }
                    }
                } catch {}
            }

            localCards.forEach(srcCard => {
                const pid = String(srcCard.dataset.postId || '').trim();
                if (pid && seenIds.has(pid)) return;
                if (pid) seenIds.add(pid);
                const clone = srcCard.cloneNode(true);
                syncFeedProductCardSelection(clone);
                frag.appendChild(clone);
            });

            hubFeed.replaceChildren(frag);
            filterServiceItems();
            } finally {
                if (window.__infinityPendingFeeds) window.__infinityPendingFeeds.delete('serviceHubFeed');
                if (typeof window.checkActiveFeedShimmer === 'function') window.checkActiveFeedShimmer();
            }
        }
        window.renderServiceHubFeed = renderServiceHubFeed;

        function openServiceHub() {
            document.getElementById('serviceHubOverlay').style.display = 'block';
            document.getElementById('marketMatrixPage').style.display = 'none';
            window.scrollTo(0, 0);
            void renderServiceHubFeed();
            if (typeof window.checkActiveFeedShimmer === 'function') window.checkActiveFeedShimmer();
        }

        function closeServiceHub() {
            document.getElementById('serviceHubOverlay').style.display = 'none';
            document.getElementById('marketMatrixPage').style.display = 'flex';
            if (typeof window.checkActiveFeedShimmer === 'function') window.checkActiveFeedShimmer();
        }

        function handleServiceTopAddButtonClick() {
            currentEditingServiceCard = null;
            serviceUploadedImgUrl = '';

            const titleText = document.getElementById('service-modal-title-text');
            const submitBtn = document.getElementById('service-modal-submit-btn');
            const container = document.getElementById('service-dynamic-form-fields');

            submitBtn.innerText = 'Save Entry';
            titleText.innerText = 'Add New Service';

            container.innerHTML = `
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Service Name / Title</label>
                <input type="text" id="s-field-1" placeholder="Enter service name..." style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;">
            </div>
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Cost Value / Subtext (e.g. ₹COST)</label>
                <input type="text" id="s-field-2" placeholder="Product • ₹COST" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;">
            </div>
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Description</label>
                <textarea id="s-field-3" rows="3" placeholder="Enter service details..." style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;"></textarea>
            </div>
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Upload Image (Optional)</label>
                <input type="file" accept="image/*" onchange="handleServiceImageUpload(event)" style="width:100%; color:#fff;">
            </div>
        `;

            document.getElementById('service-add-modal').style.display = 'flex';
        }

        async function handleServiceImageUpload(event) {
            const file = event.target.files[0];
            if (!file) return;
            serviceUploadedImgUrl = await window.uploadImageToImgBB(file, 'works');
        }

        function closeServiceAddModal() {
            document.getElementById('service-add-modal').style.display = 'none';
        }

        function submitNewServiceItem() {
            const val1 = document.getElementById('s-field-1').value.trim();
            const val2 = document.getElementById('s-field-2').value.trim();
            const val3 = document.getElementById('s-field-3').value.trim();

            if (!val1) {
                alert('Please fill out the service name.');
                return;
            }

            const title = val1;
            const sub = val2 ? val2 : 'Service';
            const desc = val3 || 'No description added.';
            const defaultImg = 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=500&q=80';
            const img = serviceUploadedImgUrl || defaultImg;

            if (currentEditingServiceCard) {
                currentEditingServiceCard.setAttribute('data-title', title.toLowerCase());
                currentEditingServiceCard.querySelector('.item-title').innerText = title;
                currentEditingServiceCard.querySelector('.item-sub').innerText = sub;
                if (serviceUploadedImgUrl) {
                    currentEditingServiceCard.querySelector('.item-card-img').src = serviceUploadedImgUrl;
                }
                currentEditingServiceCard.onclick = function() {
                    openServiceItemDetails(title, sub, desc, serviceUploadedImgUrl || currentEditingServiceCard.querySelector('.item-card-img').src);
                };
                syncBusinessListingEdit(currentEditingServiceCard, 'service', title, sub, desc, serviceUploadedImgUrl || currentEditingServiceCard.querySelector('.item-card-img').src);
            } else {
                addBusinessListing('service', title, sub, desc, img);
            }

            closeServiceAddModal();
            filterServiceItems();
        }

        function openServiceEditCardModal(e, btn) {
            e.stopPropagation();
            currentEditingServiceCard = btn.closest('.item-card');

            const titleText = document.getElementById('service-modal-title-text');
            const submitBtn = document.getElementById('service-modal-submit-btn');
            const container = document.getElementById('service-dynamic-form-fields');

            titleText.innerText = 'Edit Service';
            submitBtn.innerText = 'Save Changes';

            const currentTitle = currentEditingServiceCard.querySelector('.item-title').innerText;
            const currentSub = currentEditingServiceCard.querySelector('.item-sub').innerText;
            const currentImg = currentEditingServiceCard.querySelector('.item-card-img').src;
            serviceUploadedImgUrl = currentImg;

            container.innerHTML = `
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Service Name</label>
                <input type="text" id="s-field-1" value="${escapeHtml(currentTitle)}" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;">
            </div>
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Cost Value / Subtext</label>
                <input type="text" id="s-field-2" value="${escapeHtml(currentSub)}" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;">
            </div>
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Description</label>
                <textarea id="s-field-3" rows="3" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;">${escapeHtml(currentEditingServiceCard.dataset.description || 'Update details...')}</textarea>
            </div>
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Replace Image (Optional)</label>
                <input type="file" accept="image/*" onchange="handleServiceImageUpload(event)" style="width:100%; color:#fff;">
            </div>
        `;

            document.getElementById('service-add-modal').style.display = 'flex';
        }

        function openServiceItemDetails(title, sub, description, imgUrl = '') {
            document.getElementById('service-detail-item-title').innerText = title;
            document.getElementById('service-detail-item-sub').innerText = sub;
            document.getElementById('service-detail-item-desc').innerText = description;
            const imgContainer = document.getElementById('service-detail-img-container');
            const imgElement = document.getElementById('service-detail-item-img');

            if (imgUrl) {
                imgElement.src = imgUrl;
                imgContainer.style.display = 'block';
            } else {
                imgContainer.style.display = 'none';
            }

            document.getElementById('service-item-detail-page').style.display = 'block';
        }

        function closeServiceItemDetails() {
            document.getElementById('service-item-detail-page').style.display = 'none';
        }

        function filterServiceItems() {
            const inputEl = document.getElementById('service-search-input');
            const query = (inputEl ? inputEl.value : '').toLowerCase().trim();
            const hubCards = document.querySelectorAll('#serviceHubFeed .social-post-card');
            let visibleCount = 0;

            hubCards.forEach(card => {
                const frame = card.querySelector('.product-feed-rainbow-frame');
                const titleText = (frame?.querySelector('.product-feed-title')?.textContent || '').toLowerCase();
                const catText = (frame?.querySelector('.product-feed-category')?.textContent || '').toLowerCase();
                const descText = (frame?.dataset?.productDesc || '').toLowerCase();
                const authorText = (card.dataset.postAuthor || card.querySelector('.post-author-info h4')?.textContent || '').toLowerCase();
                const haystack = `${titleText} ${catText} ${descText} ${authorText}`;
                const matchesSearch = !query || haystack.includes(query);
                const matchesCat = !activeServiceHubCategory || activeServiceHubCategory === 'all' || haystack.includes(activeServiceHubCategory);
                const isGridMode = Boolean(card.closest('.social-feed.matrix-grid'));
                const hasRealMedia = Boolean(card.querySelector('.post-media-container img, .post-media-container video'));
                const show = matchesSearch && matchesCat && (!isGridMode || hasRealMedia);
                card.style.display = show ? 'flex' : 'none';
                if (show) visibleCount += 1;
                syncFeedProductCardSelection(card);
            });

            const emptyEl = document.getElementById('serviceHubEmptyState');
            if (emptyEl) emptyEl.style.display = visibleCount === 0 ? 'block' : 'none';

            document.querySelectorAll('#all-services-list .item-card').forEach(card => {
                const titleAttr = (card.getAttribute('data-title') || '').toLowerCase();
                const textTitle = (card.querySelector('.item-title')?.textContent || '').toLowerCase();
                const textSub = (card.querySelector('.item-sub')?.textContent || '').toLowerCase();
                const haystack = `${titleAttr} ${textTitle} ${textSub}`;
                card.style.display = (!query || haystack.includes(query)) ? 'flex' : 'none';
                if (typeof applyServiceCardCartVisual === 'function') {
                    applyServiceCardCartVisual(card);
                }
            });
        }

        // ── SERVICE CART & ESTIMATION CONFIRMATION FLOW ──
        const serviceCartState = Object.create(null);

        function getServiceCardKey(card) {
            if (!card) return '';
            if (card.dataset.serviceKey) return card.dataset.serviceKey;
            if (card.dataset.businessListingId) return card.dataset.businessListingId;
            const t = (card.querySelector('.item-title')?.textContent || 'service').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
            return `svc-${t}`;
        }

        function applyServiceCardCartVisual(card) {
            if (!card) return;
            const key = getServiceCardKey(card);
            const entry = serviceCartState[key];
            const qty = entry ? Number(entry.quantity) || 0 : 0;
            const isSelected = qty > 0;
            const tickBtn = card.querySelector('.service-select-tick');
            const badge = card.querySelector('.service-qty-badge');

            card.style.borderColor = isSelected ? '#22c55e' : '#2e2e38';
            if (tickBtn) {
                if (isSelected) {
                    tickBtn.style.background = '#16a34a';
                    tickBtn.style.borderColor = '#22c55e';
                    tickBtn.style.color = '#ffffff';
                    tickBtn.innerHTML = '<i class="fa-solid fa-check"></i>';
                } else {
                    tickBtn.style.background = 'rgba(0,0,0,0.45)';
                    tickBtn.style.borderColor = 'rgba(255,255,255,0.45)';
                    tickBtn.style.color = 'transparent';
                    tickBtn.innerHTML = '';
                }
            }
            if (badge) {
                badge.textContent = String(qty);
                badge.style.display = isSelected ? 'inline-flex' : 'none';
            }
        }

        function updateServiceCartBadge() {
            const totalQty = Object.values(serviceCartState).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
            const badge = document.getElementById('serviceCartBadgeCount');
            if (badge) {
                badge.textContent = String(totalQty);
                badge.style.display = totalQty > 0 ? 'flex' : 'none';
            }
            if (typeof currentAllInfoTab !== 'undefined' && currentAllInfoTab === 'info-view-services') {
                const aiBadge = document.getElementById('allInfoCartBadgeCount');
                if (aiBadge) {
                    aiBadge.textContent = String(totalQty);
                    aiBadge.style.display = totalQty > 0 ? 'flex' : 'none';
                }
            }
        }

        function buildServiceCartPayloadFromCard(card, qty) {
            const key = getServiceCardKey(card);
            return {
                key,
                id: card.dataset.businessListingId || key,
                title: card.querySelector('.item-title')?.textContent?.trim() || 'Service',
                subtitle: card.querySelector('.item-sub')?.textContent?.trim() || '',
                description: card.dataset.description || '',
                image_url: card.querySelector('.item-card-img')?.src || '',
                quantity: qty
            };
        }

        function toggleServiceCardSelection(e, btn) {
            if (e) e.stopPropagation();
            const card = btn ? btn.closest('.item-card') : null;
            if (!card) return;
            const key = getServiceCardKey(card);
            if (serviceCartState[key] && serviceCartState[key].quantity > 0) {
                delete serviceCartState[key];
            } else {
                serviceCartState[key] = buildServiceCartPayloadFromCard(card, 1);
            }
            applyServiceCardCartVisual(card);
            updateServiceCartBadge();
        }

        function incrementServiceCardQty(e, btn) {
            if (e) e.stopPropagation();
            const card = btn ? btn.closest('.item-card') : null;
            if (!card) return;
            const key = getServiceCardKey(card);
            const currentQty = serviceCartState[key] ? (Number(serviceCartState[key].quantity) || 0) : 0;
            serviceCartState[key] = buildServiceCartPayloadFromCard(card, currentQty + 1);
            applyServiceCardCartVisual(card);
            updateServiceCartBadge();
        }

        function renderServiceConfirmationItems() {
            const listEl = document.getElementById('serviceConfirmItemsList');
            const summaryBadge = document.getElementById('serviceConfirmSummaryBadge');
            const totalAmountEl = document.getElementById('serviceConfirmTotalAmount');
            if (!listEl) return;

            const items = Object.values(serviceCartState).filter(i => (Number(i.quantity) || 0) > 0);
            const totalQty = items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
            const totalAmount = items.reduce((s, i) => s + parseProductUnitPrice(i.subtitle) * (Number(i.quantity) || 0), 0);

            if (summaryBadge) summaryBadge.textContent = `${totalQty} item${totalQty === 1 ? '' : 's'}`;
            if (totalAmountEl) totalAmountEl.textContent = totalAmount > 0 ? `₹${totalAmount.toLocaleString('en-IN')}` : 'Est. After Service';

            if (items.length === 0) {
                listEl.innerHTML = '<div style="text-align:center; padding: 18px; color:#8888a0; font-size:0.88rem;">No services selected. Go back and select services using the tick or + button.</div>';
                return;
            }

            listEl.innerHTML = items.map(item => `
                <div style="display:flex; align-items:center; gap:10px; background:#121318; border:1px solid #262936; border-radius:10px; padding:10px;">
                    <img src="${escapeHtml(item.image_url || '')}" alt="${escapeHtml(item.title)}" style="width:48px; height:48px; object-fit:cover; border-radius:8px; flex-shrink:0;" />
                    <div style="flex:1; min-width:0;">
                        <div style="font-weight:700; font-size:0.9rem; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(item.title)}</div>
                        <div style="font-size:0.78rem; color:#4ade80; margin-top:2px;">${escapeHtml(item.subtitle)}</div>
                    </div>
                    <div style="display:flex; align-items:center; gap:6px;">
                        <button type="button" onclick="adjustServiceOrderItemQty('${escapeHtml(item.key)}', -1)" style="width:26px; height:26px; border-radius:6px; border:1px solid #333848; background:#1e2029; color:#fff; font-weight:700; cursor:pointer;">-</button>
                        <span style="min-width:20px; text-align:center; font-weight:800; font-size:0.88rem; color:#fff;">${Number(item.quantity)}</span>
                        <button type="button" onclick="adjustServiceOrderItemQty('${escapeHtml(item.key)}', 1)" style="width:26px; height:26px; border-radius:6px; border:1px solid #22c55e; background:#143321; color:#4ade80; font-weight:700; cursor:pointer;">+</button>
                    </div>
                </div>
            `).join('');
        }

        function adjustServiceOrderItemQty(key, delta) {
            const item = serviceCartState[key];
            if (!item) return;
            const nextQty = (Number(item.quantity) || 0) + delta;
            if (nextQty <= 0) {
                delete serviceCartState[key];
            } else {
                item.quantity = nextQty;
            }
            document.querySelectorAll('#all-services-list .item-card').forEach(card => {
                if (getServiceCardKey(card) === key) applyServiceCardCartVisual(card);
            });
            updateServiceCartBadge();
            renderServiceConfirmationItems();
        }

        async function prefillServiceCustomerDetails() {
            const nameEl = document.getElementById('serviceCustomerName');
            const userEl = document.getElementById('serviceCustomerUsername');
            const addrEl = document.getElementById('serviceDeliveryAddress');
            const phoneEl = document.getElementById('serviceCustomerPhone');
            try {
                const ud = JSON.parse(localStorage.getItem('userData') || 'null');
                const prof = ud?.profile || {};
                if (nameEl && !nameEl.value.trim()) {
                    nameEl.value = prof.full_name || prof.display_name || prof.username || '';
                }
                if (userEl && !userEl.value.trim() && prof.username) {
                    userEl.value = prof.username;
                }
                const uid = prof.id ? String(prof.id) : '';
                if (uid && ((addrEl && !addrEl.value.trim()) || (phoneEl && !phoneEl.value.trim()))) {
                    const res = await fetch('/api/profile/contact?user_id=' + encodeURIComponent(uid), { credentials: 'include', cache: 'no-store' });
                    if (res.ok) {
                        const json = await res.json();
                        if (json?.success && json.data) {
                            if (phoneEl && !phoneEl.value.trim() && json.data.contact_phone) phoneEl.value = json.data.contact_phone;
                            if (addrEl && !addrEl.value.trim() && json.data.contact_location) addrEl.value = json.data.contact_location;
                        }
                    }
                }
            } catch {}
        }

        function openServiceConfirmationPage() {
            const items = Object.values(serviceCartState).filter(i => (Number(i.quantity) || 0) > 0);
            if (items.length === 0) {
                alert('Please select at least one service using the tick mark or + button.');
                return;
            }
            const statusEl = document.getElementById('serviceConfirmStatus');
            if (statusEl) {
                statusEl.style.display = 'none';
                statusEl.textContent = '';
            }
            renderServiceConfirmationItems();
            void prefillServiceCustomerDetails();
            const overlay = document.getElementById('serviceConfirmationOverlay');
            if (overlay) overlay.style.display = 'block';
        }

        function closeServiceConfirmationPage() {
            const overlay = document.getElementById('serviceConfirmationOverlay');
            if (overlay) overlay.style.display = 'none';
        }

        async function submitServiceOrder() {
            const items = Object.values(serviceCartState).filter(i => (Number(i.quantity) || 0) > 0);
            const nameEl = document.getElementById('serviceCustomerName');
            const userEl = document.getElementById('serviceCustomerUsername');
            const addrEl = document.getElementById('serviceDeliveryAddress');
            const phoneEl = document.getElementById('serviceCustomerPhone');
            const statusEl = document.getElementById('serviceConfirmStatus');
            const submitBtn = document.getElementById('confirmServiceSubmitBtn');

            const customerName = nameEl ? nameEl.value.trim() : '';
            const customerUsername = userEl ? userEl.value.trim() : '';
            const deliveryAddress = addrEl ? addrEl.value.trim() : '';
            const phoneNumber = phoneEl ? phoneEl.value.trim() : '';

            if (items.length === 0) {
                alert('Please select at least one service.');
                return;
            }
            if (!customerName || !customerUsername || !deliveryAddress || !phoneNumber) {
                if (statusEl) {
                    statusEl.style.display = 'block';
                    statusEl.style.background = 'rgba(239, 68, 68, 0.14)';
                    statusEl.style.border = '1px solid rgba(239, 68, 68, 0.45)';
                    statusEl.style.color = '#fca5a5';
                    statusEl.textContent = 'Please fill in Name, Username, Delivery Address, and Phone Number.';
                }
                return;
            }

            let buyerUserId = null;
            try {
                const ud = JSON.parse(localStorage.getItem('userData') || 'null');
                if (ud?.profile?.id) buyerUserId = String(ud.profile.id);
            } catch {}

            const totalAmount = items.reduce((s, i) => s + parseProductUnitPrice(i.subtitle) * (Number(i.quantity) || 0), 0);

            if (submitBtn) submitBtn.disabled = true;
            try {
                const res = await fetch('/api/service-orders', {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        buyer_user_id: buyerUserId,
                        customer_name: customerName,
                        customer_username: customerUsername,
                        delivery_address: deliveryAddress,
                        phone_number: phoneNumber,
                        payment_method: 'FEES AFTER SERVICE DONE',
                        items,
                        total_amount: totalAmount
                    })
                });
                const json = await res.json().catch(() => ({}));
                if (!res.ok || !json?.success) {
                    throw new Error(json?.error?.message || 'Could not save service.');
                }

                const itemsLines = items.map(i => `• ${i.title} × ${i.quantity}`).join('\n');
                const whatsappMsg = `Could you please confirm the service?\n\nName: ${customerName}\nUsername: ${customerUsername}\nPhone: ${phoneNumber}\nDelivery Address: ${deliveryAddress}\nPayment: FEES AFTER SERVICE DONE\nServices:\n${itemsLines}`;
                const targetPhone = String(json.business_phone || '').replace(/\D/g, '');
                const waUrl = targetPhone
                    ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(whatsappMsg)}`
                    : `https://wa.me/?text=${encodeURIComponent(whatsappMsg)}`;

                alert('Could you please confirm the service?');
                notifyBookingsAndPaymentsUpdated();
                window.open(waUrl, '_blank', 'noopener,noreferrer');

                Object.keys(serviceCartState).forEach(k => delete serviceCartState[k]);
                document.querySelectorAll('#all-services-list .item-card').forEach(card => applyServiceCardCartVisual(card));
                updateServiceCartBadge();
                closeServiceConfirmationPage();
            } catch (err) {
                if (statusEl) {
                    statusEl.style.display = 'block';
                    statusEl.style.background = 'rgba(239, 68, 68, 0.14)';
                    statusEl.style.border = '1px solid rgba(239, 68, 68, 0.45)';
                    statusEl.style.color = '#fca5a5';
                    statusEl.textContent = err?.message || 'Service booking failed. Please try again.';
                }
            } finally {
                if (submitBtn) submitBtn.disabled = false;
            }
        }

        window.toggleServiceCardSelection = toggleServiceCardSelection;
        window.incrementServiceCardQty = incrementServiceCardQty;
        window.openServiceConfirmationPage = openServiceConfirmationPage;
        window.closeServiceConfirmationPage = closeServiceConfirmationPage;
        window.adjustServiceOrderItemQty = adjustServiceOrderItemQty;
        window.submitServiceOrder = submitServiceOrder;

        // ── VACANCIES HUB INTEGRATION SCRIPT ──
        let vacancyUploadedImgUrl = '';
        let currentEditingVacancyCard = null;

        function openVacancyHub() {
            document.getElementById('vacancyHubOverlay').style.display = 'block';
            document.getElementById('marketMatrixPage').style.display = 'none';
            window.scrollTo(0, 0);
            if (typeof syncBusinessInfoCardsToJobsCatalog === 'function') {
                syncBusinessInfoCardsToJobsCatalog('vacancy');
            }
            if (typeof window.loadJobsCatalogFromDatabase === 'function') {
                void window.loadJobsCatalogFromDatabase('vacancy');
            }
        }

        function closeVacancyHub() {
            document.getElementById('vacancyHubOverlay').style.display = 'none';
            document.getElementById('marketMatrixPage').style.display = 'flex';
        }

        function handleVacancyTopAddButtonClick() {
            currentEditingVacancyCard = null;
            vacancyUploadedImgUrl = '';

            const titleText = document.getElementById('vacancy-modal-title-text');
            const submitBtn = document.getElementById('vacancy-modal-submit-btn');
            const container = document.getElementById('vacancy-dynamic-form-fields');

            submitBtn.innerText = 'Save Entry';
            titleText.innerText = 'Add New Vacancy';

            container.innerHTML = `
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Job Title / Role</label>
                <input type="text" id="v-field-1" placeholder="e.g. Store Helper" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;">
            </div>
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Cost Value Only (e.g. 12,000)</label>
                <input type="text" id="v-field-2" placeholder="12,000" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;">
            </div>
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Description & Eligibility</label>
                <textarea id="v-field-3" rows="3" placeholder="Enter vacancy details..." style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;"></textarea>
            </div>
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Upload Image (Optional)</label>
                <input type="file" accept="image/*" onchange="handleVacancyImageUpload(event)" style="width:100%; color:#fff;">
            </div>
        `;

            document.getElementById('vacancy-add-modal').style.display = 'flex';
        }

        async function handleVacancyImageUpload(event) {
            const file = event.target.files[0];
            if (!file) return;
            vacancyUploadedImgUrl = await window.uploadImageToImgBB(file, 'works');
        }

        function closeVacancyAddModal() {
            document.getElementById('vacancy-add-modal').style.display = 'none';
        }

        function submitNewVacancyItem() {
            const val1 = document.getElementById('v-field-1').value.trim();
            const val2 = document.getElementById('v-field-2').value.trim();
            const val3 = document.getElementById('v-field-3').value.trim();

            if (!val1) {
                alert('Please fill out the job title.');
                return;
            }

            const title = val1;
            const costVal = val2 ? val2 : 'COST';
            const sub = `Salary: ₹${costVal.replace(/^₹\s*/, '').replace(/\s*\/\s*month$/i, '')} / month`;
            const desc = val3 || 'No description added.';
            const defaultImg = 'https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=500&q=80';
            const img = vacancyUploadedImgUrl || defaultImg;

            if (currentEditingVacancyCard) {
                currentEditingVacancyCard.setAttribute('data-title', title.toLowerCase());
                currentEditingVacancyCard.querySelector('.item-title').innerText = title;
                currentEditingVacancyCard.querySelector('.item-sub').innerText = sub;
                if (vacancyUploadedImgUrl) {
                    currentEditingVacancyCard.querySelector('.item-card-img').src = vacancyUploadedImgUrl;
                }
                currentEditingVacancyCard.onclick = function() {
                    openVacancyItemDetails(title, sub, desc, vacancyUploadedImgUrl || currentEditingVacancyCard.querySelector('.item-card-img').src);
                };
                syncBusinessListingEdit(currentEditingVacancyCard, 'vacancy', title, sub, desc, vacancyUploadedImgUrl || currentEditingVacancyCard.querySelector('.item-card-img').src);
            } else {
                addBusinessListing('vacancy', title, sub, desc, img);
            }

            closeVacancyAddModal();
            filterVacancyItems();
        }

        function openVacancyEditCardModal(e, btn) {
            e.stopPropagation();
            currentEditingVacancyCard = btn.closest('.item-card');

            const titleText = document.getElementById('vacancy-modal-title-text');
            const submitBtn = document.getElementById('vacancy-modal-submit-btn');
            const container = document.getElementById('vacancy-dynamic-form-fields');

            titleText.innerText = 'Edit Vacancy';
            submitBtn.innerText = 'Save Changes';

            const currentTitle = currentEditingVacancyCard.querySelector('.item-title').innerText;
            const currentSub = currentEditingVacancyCard.querySelector('.item-sub').innerText;

            let currentCostVal = currentSub
                .replace(/^Salary:\s*/i, '')
                .replace(/^₹/, '')
                .replace(/\s*\/\s*month$/i, '');
            if (currentCostVal === 'COST') currentCostVal = '';

            const currentImg = currentEditingVacancyCard.querySelector('.item-card-img').src;
            vacancyUploadedImgUrl = currentImg;

            container.innerHTML = `
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Job Title / Role</label>
                <input type="text" id="v-field-1" value="${escapeHtml(currentTitle)}" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;">
            </div>
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Cost Value Only (e.g. 12,000)</label>
                <input type="text" id="v-field-2" value="${escapeHtml(currentCostVal)}" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;">
            </div>
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Description & Eligibility</label>
                <textarea id="v-field-3" rows="3" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;">${escapeHtml(currentEditingVacancyCard.dataset.description || 'Update details...')}</textarea>
            </div>
            <div class="form-group" style="margin-bottom: 12px;">
                <label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Replace Image (Optional)</label>
                <input type="file" accept="image/*" onchange="handleVacancyImageUpload(event)" style="width:100%; color:#fff;">
            </div>
        `;

            document.getElementById('vacancy-add-modal').style.display = 'flex';
        }

        function openVacancyItemDetails(title, sub, description, imgUrl = '') {
            document.getElementById('vacancy-detail-item-title').innerText = title;
            document.getElementById('vacancy-detail-item-sub').innerText = sub;
            document.getElementById('vacancy-detail-item-desc').innerText = description;
            const imgContainer = document.getElementById('vacancy-detail-img-container');
            const imgElement = document.getElementById('vacancy-detail-item-img');

            if (imgUrl) {
                imgElement.src = imgUrl;
                imgContainer.style.display = 'block';
            } else {
                imgContainer.style.display = 'none';
            }

            document.getElementById('vacancy-item-detail-page').style.display = 'block';
        }

        function closeVacancyItemDetails() {
            document.getElementById('vacancy-item-detail-page').style.display = 'none';
        }

        function filterVacancyItems() {
            const query = document.getElementById('vacancy-search-input').value.toLowerCase().trim();
            document.querySelectorAll('#all-vacancies-list .item-card').forEach(card => {
                const title = card.getAttribute('data-title');
                card.style.display = (!query || (title && title.includes(query))) ? 'flex' : 'none';
            });
        }

        /* Open the custom menu overlay when logged out, or jump directly to the user's respective page when logged in */
        function openUserMenuOverlay() {
            const overlay = document.getElementById('userMenuOverlay');
            if (overlay && overlay.dataset.authMode === 'logged-in' && typeof window.openMyProfileFromMenu === 'function') {
                window.openMyProfileFromMenu();
                return;
            }
            if (overlay) overlay.style.display = 'flex';
        }

        /* Close the custom menu overlay */
        function closeUserMenuOverlay() {
            document.getElementById('userMenuOverlay').style.display = 'none';
        }

        function openWorkerProfilePage() {
            const workerProfileFrame = document.getElementById('workerProfileFrame');
            if (!workerProfileFrame.hasAttribute('srcdoc') || workerProfileFrame.dataset.readonlyMode === 'true') {
                const workerProfileSource = document.getElementById('workerProfileDocumentSource').content.textContent;
                if (!workerProfileSource) {
                    console.error('Unable to open the worker profile: embedded page source is missing.');
                    return;
                }
                workerProfileFrame.dataset.readonlyMode = 'false';
                workerProfileFrame.srcdoc = workerProfileSource;
            }
            document.getElementById('workerProfileOverlay').style.display = 'block';
            try { if (workerProfileFrame.contentWindow && typeof workerProfileFrame.contentWindow.syncWorkerFeedFooter === 'function') workerProfileFrame.contentWindow.syncWorkerFeedFooter(); } catch {}
            try { localStorage.setItem('infinityActivePageView', 'creator'); } catch {}
        }

        function closeWorkerProfilePage() {
            document.getElementById('workerProfileOverlay').style.display = 'none';
            document.body.classList.remove('viewing-other-profile'); const _ff = document.querySelector('.fixed-footer'); if (_ff) _ff.style.display = 'flex';
            try { localStorage.setItem('infinityActivePageView', 'home'); } catch {}
            if (typeof window.resetInfinityUrlToHome === 'function') window.resetInfinityUrlToHome();
        }



        function normalizeExternalMediaUrl(rawUrl) {
            try {
                const u = new URL(String(rawUrl || '').trim());
                const driveMatch = u.hostname.includes('drive.google.com') && u.pathname.match(/\/file\/d\/([^/]+)/);
                if (driveMatch) return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
                const driveOpenId = u.hostname.includes('drive.google.com') ? u.searchParams.get('id') : null;
                if (driveOpenId) return `https://lh3.googleusercontent.com/d/${driveOpenId}`;
                if (u.hostname.includes('dropbox.com')) {
                    u.searchParams.delete('dl');
                    u.searchParams.set('raw', '1');
                    return u.toString();
                }
                if (u.hostname === 'github.com' && u.pathname.includes('/blob/')) {
                    return `https://raw.githubusercontent.com${u.pathname.replace('/blob/', '/')}`;
                }
                return u.toString();
            } catch {
                return String(rawUrl || '').trim();
            }
        }


        function getVideoEmbedUrl(rawUrl) {
            try {
                const u = new URL(String(rawUrl || '').trim());
                if (u.hostname.includes('youtube.com')) {
                    if (u.pathname.startsWith('/embed/')) return u.toString();
                    if (u.pathname.startsWith('/shorts/')) {
                        const id = u.pathname.split('/')[2];
                        if (id) return `https://www.youtube.com/embed/${id}?rel=0`;
                    }
                    const v = u.searchParams.get('v');
                    if (v) return `https://www.youtube.com/embed/${v}?rel=0`;
                }
                if (u.hostname === 'youtu.be') {
                    const id = u.pathname.replace(/^\//, '').split('/')[0];
                    if (id) return `https://www.youtube.com/embed/${id}?rel=0`;
                }
                if (u.hostname.includes('vimeo.com')) {
                    const id = u.pathname.replace(/^\//, '').split('/')[0];
                    if (id && /^\d+$/.test(id)) return `https://player.vimeo.com/video/${id}`;
                }
                if (u.hostname.includes('drive.google.com')) {
                    const m = u.pathname.match(/\/file\/d\/([^/]+)/);
                    const id = m?.[1] || u.searchParams.get('id');
                    if (id) return `https://drive.google.com/file/d/${id}/preview`;
                }
            } catch {}
            return null;
        }

        window.handleInfinityMediaError = function (el, originalUrl, mediaType) {
            if (!el) return;
            if (!el.dataset.proxyTried) {
                el.dataset.proxyTried = '1';
                el.src = `/api/media/proxy?url=${encodeURIComponent(originalUrl)}`;
                if (typeof el.load === 'function') el.load();
                return;
            }
            const link = document.createElement('a');
            link.href = originalUrl;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.textContent = `Open ${mediaType || 'media'} link ↗`;
            link.style.cssText = 'display:inline-flex; align-items:center; gap:6px; padding:10px 14px; border:1px solid rgba(57,232,244,0.4); border-radius:8px; color:#39e8f4; text-decoration:none; font-size:0.85rem;';
            el.replaceWith(link);
        };

        window.handleInfinityImageError = function (img, originalUrl) {
            if (!img) return;
            if (!img.dataset.proxyTried) {
                img.dataset.proxyTried = '1';
                img.src = `/api/media/proxy?url=${encodeURIComponent(originalUrl)}`;
                return;
            }
            const link = document.createElement('a');
            link.href = originalUrl;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.textContent = 'Open image link ↗';
            link.style.cssText = 'display:inline-flex; align-items:center; gap:6px; padding:10px 14px; border:1px solid rgba(57,232,244,0.4); border-radius:8px; color:#39e8f4; text-decoration:none; font-size:0.85rem;';
            img.replaceWith(link);
        };

        function serializeRichPostElement(el) {
            if (!el) return '';
            const plain = (el.innerText || el.textContent || '').trim();
            const html = (el.innerHTML || '').trim();
            if (!plain && !html) return '';
            const bg = (el.style?.backgroundColor || '').trim();
            if (bg && bg.toLowerCase() !== '#ffffff' && bg.toLowerCase() !== 'rgb(255, 255, 255)' && bg.toLowerCase() !== 'transparent') {
                return `<div class="infinity-rich-post" style="background-color:${bg}; padding:10px; border-radius:8px; color:#111;">${html}</div>`;
            }
            return html || plain;
        }

        function sanitizeRichPostHtml(rawHtml) {
            const str = String(rawHtml ?? '');
            if (!str) return '';
            if (!/<[a-z][\s\S]*>/i.test(str)) {
                const tmp = document.createElement('span');
                tmp.textContent = str;
                return tmp.innerHTML;
            }
            const tpl = document.createElement('template');
            tpl.innerHTML = str;
            tpl.content.querySelectorAll('script, style, iframe, object, embed, link, meta, base, form').forEach(n => n.remove());
            tpl.content.querySelectorAll('*').forEach(el => {
                Array.from(el.attributes).forEach(attr => {
                    const name = attr.name.toLowerCase();
                    const val = attr.value.trim().toLowerCase();
                    if (name.startsWith('on') || val.startsWith('javascript:') || val.startsWith('data:text/html')) {
                        el.removeAttribute(attr.name);
                    }
                });
            });
            return tpl.innerHTML;
        }

        async function savePostCardToDatabase(card, postType, contentText, mediaUrl) {
            if (!window.requireInfinityAuthForPost()) return null;
            if (!card) return null;
            const existingId = card.dataset.postId;
            const validTypes = ['text', 'image', 'video', 'audio', 'file', 'service', 'product', 'vacancy', 'job', 'poll'];
            const typesList = Array.isArray(postType)
                ? postType.map(t => String(t || '').trim().toLowerCase()).filter(Boolean)
                : [String(postType || 'text').trim().toLowerCase()];
            const safeType = typesList.find(t => validTypes.includes(t)) || 'text';
            if (safeType === 'text' && !String(contentText || '').trim() && !mediaUrl) {
                return null;
            }

            try {
                if (existingId && /^[0-9a-f-]{36}$/i.test(existingId)) {
                    const res = await fetch('/api/posts', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'include',
                        body: JSON.stringify({
                            id: existingId,
                            content: contentText !== undefined ? contentText : undefined,
                            media_url: mediaUrl !== undefined ? mediaUrl : undefined
                        })
                    });
                    if (res.ok) {
                        const json = await res.json();
                        return json.data || null;
                    }
                } else {
                    const res = await fetch('/api/posts', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'include',
                        body: JSON.stringify({
                            type: safeType,
                            types: typesList,
                            content: contentText || '',
                            media_url: mediaUrl || null,
                            visibility: 'public',
                            scheduled_at: card.dataset.scheduledAt || undefined,
                            avatar_tag: card.dataset.avatarTag || undefined,
                            author_id: card.dataset.authorId || undefined,
                            product_initial_price: card.dataset.productInitialPrice ? Number(card.dataset.productInitialPrice) : undefined,
                            product_final_price: card.dataset.productFinalPrice ? Number(card.dataset.productFinalPrice) : undefined,
                            product_category: card.dataset.productCategory || undefined,
                            product_rating: card.dataset.productRating ? Number(card.dataset.productRating) : undefined,
                            service_initial_price: card.dataset.serviceInitialPrice ? Number(card.dataset.serviceInitialPrice) : undefined,
                            service_final_price: card.dataset.serviceFinalPrice ? Number(card.dataset.serviceFinalPrice) : undefined,
                            service_initial_min_price: card.dataset.serviceInitialMinPrice ? Number(card.dataset.serviceInitialMinPrice) : undefined,
                            service_initial_max_price: card.dataset.serviceInitialMaxPrice ? Number(card.dataset.serviceInitialMaxPrice) : undefined,
                            service_final_min_price: card.dataset.serviceFinalMinPrice ? Number(card.dataset.serviceFinalMinPrice) : undefined,
                            service_final_max_price: card.dataset.serviceFinalMaxPrice ? Number(card.dataset.serviceFinalMaxPrice) : undefined,
                            service_category: card.dataset.serviceCategory || undefined,
                            service_rating: card.dataset.serviceRating ? Number(card.dataset.serviceRating) : undefined
                        })
                    });
                    if (res.status === 401) {
                        window.location.href = '/login?type=personal&register=true';
                        return null;
                    }
                    if (res.ok) {
                        const json = await res.json();
                        if (json.success && json.data?.id) {
                            card.dataset.postId = json.data.id;
                            if (typeof addPostToInfinityCache === 'function') addPostToInfinityCache(json.data);
                            if (typeof window.syncPublishedPostToProfileFeeds === 'function') {
                                window.syncPublishedPostToProfileFeeds(json.data, card.dataset.optimisticPublishId || '');
                            }
                            return json.data;
                        }
                    } else {
                        const errJson = await res.json().catch(() => ({}));
                        console.error('Post save failed:', res.status, errJson);
                        if (errJson?.error?.message) alert(errJson.error.message);
                    }
                }
            } catch (err) {
                console.warn('Could not save post to database:', err);
            }
            return null;
        }

        function initializeEditableProfileFeed(feed) {
            if (!feed) return;

            const mediaTypes = {
                image: {
                    accept: 'image/*',
                    prompt: 'Add an image to this post'
                },
                video: {
                    accept: 'video/*',
                    prompt: 'Add a video to this post'
                },
                audio: {
                    accept: 'audio/*',
                    prompt: 'Add an audio clip to this post'
                },
                file: {
                    accept: '',
                    prompt: 'Add a file to this post'
                }
            };

            feed.querySelectorAll('.social-post-card').forEach(card => {
                if (card.dataset.profileEditable === 'true') return;

                const type = card.dataset.type;
                const caption = card.querySelector('.post-text');
                if (caption) {
                    caption.textContent = '';
                    caption.classList.add('profile-feed-caption');
                    caption.contentEditable = 'true';
                    caption.setAttribute('role', 'textbox');
                    caption.setAttribute('aria-multiline', 'true');
                    caption.setAttribute('aria-label', 'Edit post text');
                    caption.dataset.placeholder = type === 'text' ? 'Write your post...' : 'Add a caption...';
                }

                if (mediaTypes[type]) {
                    let mediaContainer = card.querySelector('.post-media-container');
                    if (!mediaContainer) {
                        mediaContainer = document.createElement('div');
                        mediaContainer.className = 'post-media-container';
                        card.querySelector('.post-actions')?.before(mediaContainer);
                    }
                    mediaContainer.replaceChildren();
                    mediaContainer.removeAttribute('style');

                    const editor = document.createElement('div');
                    editor.className = 'profile-feed-media-editor';

                    const prompt = document.createElement('span');
                    prompt.className = 'profile-feed-media-prompt';
                    prompt.textContent = mediaTypes[type].prompt;

                    const preview = document.createElement('div');
                    preview.className = 'profile-feed-media-preview';
                    preview.setAttribute('aria-live', 'polite');

                    if (type === 'file') {
                        const uploadLabel = document.createElement('label');
                        uploadLabel.className = 'profile-feed-upload';
                        uploadLabel.textContent = `Choose ${type}`;

                        const input = document.createElement('input');
                        input.type = 'file';
                        input.accept = mediaTypes[type].accept;
                        input.setAttribute('aria-label', `Choose ${type} for this post`);
                        input.className = 'profile-feed-media-input';
                        uploadLabel.appendChild(input);
                        editor.append(prompt, uploadLabel, preview);
                    } else if (type === 'video') {
                        const headerRow = document.createElement('div');
                        headerRow.className = 'profile-feed-media-header-row';
                        const titleEl = document.createElement('span');
                        titleEl.className = 'profile-feed-media-title';
                        titleEl.innerHTML = '<i class="fa-solid fa-video"></i><span>Add a video <span class="profile-feed-media-accent">to this post</span></span>';
                        const getProBtn = document.createElement('button');
                        getProBtn.type = 'button';
                        getProBtn.className = 'profile-feed-get-pro-btn';
                        getProBtn.innerHTML = '<i class="fa-solid fa-crown"></i> Get Pro';
                        getProBtn.addEventListener('click', () => window.handleGetProClick());
                        headerRow.append(titleEl, getProBtn);

                        const optionsRow = document.createElement('div');
                        optionsRow.className = 'profile-feed-video-options-row';

                        const directLabel = document.createElement('label');
                        directLabel.className = 'profile-feed-upload profile-feed-video-bar';
                        directLabel.innerHTML = '<span class="profile-feed-video-bar-left"><i class="fa-solid fa-video"></i><span>Add <span class="profile-feed-media-accent">30 sec</span> Video Directly</span></span><i class="fa-solid fa-chevron-right profile-feed-video-bar-chevron"></i>';
                        const directInput = document.createElement('input');
                        directInput.type = 'file';
                        directInput.accept = 'video/*';
                        directInput.setAttribute('aria-label', 'Add 30 sec Video Directly');
                        directLabel.appendChild(directInput);

                        const urlToggleBtn = document.createElement('button');
                        urlToggleBtn.type = 'button';
                        urlToggleBtn.className = 'profile-feed-upload profile-feed-video-bar';
                        urlToggleBtn.innerHTML = '<span class="profile-feed-video-bar-left"><i class="fa-solid fa-link"></i><span>Add URL</span></span><i class="fa-solid fa-chevron-right profile-feed-video-bar-chevron"></i>';

                        optionsRow.append(directLabel, urlToggleBtn);

                        const urlRow = document.createElement('div');
                        urlRow.className = 'profile-feed-url-row';
                        urlRow.style.cssText = 'display:none; gap:8px; width:100%; align-items:center; margin-top:6px;';

                        const urlInput = document.createElement('input');
                        urlInput.type = 'url';
                        urlInput.className = 'profile-feed-url-input';
                        urlInput.placeholder = 'Paste video URL (https://...)';
                        urlInput.setAttribute('aria-label', 'Enter video URL');
                        urlInput.style.cssText = 'flex:1; min-width:0; padding:8px 10px; background:#0b0f17; border:1px solid rgba(0,240,255,0.45); border-radius:6px; color:#fff; font-size:0.85rem; outline:none;';

                        const applyBtn = document.createElement('button');
                        applyBtn.type = 'button';
                        applyBtn.className = 'profile-feed-upload';
                        applyBtn.textContent = 'Add URL';
                        applyBtn.style.cssText = 'flex-shrink:0; font-weight:700;';



                        urlToggleBtn.addEventListener('click', () => {
                            urlRow.style.display = 'flex';
                            urlInput.focus();
                        });

                        directInput.addEventListener('change', async () => {
                            if (!window.requireInfinityAuthForPost()) return;
                            const file = directInput.files && directInput.files[0];
                            if (!file) return;
                            preview.innerHTML = '<div style="padding:10px;color:#00f0ff;font-size:0.85rem;">Checking video duration (max 30s)...</div>';
                            const check = await window.validateVideoDuration30Sec(file);
                            if (!check.valid) {
                                directInput.value = '';
                                preview.innerHTML = `<div style="padding:10px;color:#ff6b6b;font-size:0.85rem;">${escapeHtml(check.error)}</div>`;
                                alert(check.error);
                                return;
                            }
                            preview.innerHTML = '<div style="padding:10px;color:#00f0ff;font-size:0.85rem;">Uploading 30s video...</div>';
                            const fd = new FormData();
                            fd.append('file', file);
                            fd.append('folder', 'works');
                            const res = await fetch('/api/worker/upload', { method: 'POST', credentials: 'include', body: fd });
                            const json = await res.json().catch(() => ({}));
                            if (!res.ok || !json?.success || !json?.data?.url) {
                                const msg = json?.error?.message || (res.status === 401 ? 'Please sign in to upload videos.' : 'Video upload failed.');
                                directInput.value = '';
                                preview.innerHTML = `<div style="padding:10px;color:#ff6b6b;font-size:0.85rem;">${escapeHtml(msg)}</div>`;
                                alert(msg);
                                return;
                            }
                            const mediaUrl = json.data.url;
                            preview.replaceChildren();
                            const media = document.createElement('video');
                            media.src = mediaUrl;
                            media.controls = true;
                            media.playsInline = true;
                            media.style.cssText = 'width:100%; height:auto; border-radius:8px; margin-top:8px; display:block; background:#000;';
                            preview.appendChild(media);
                            const card = editor.closest('.social-post-card');
                            const captionText = serializeRichPostElement(card?.querySelector('.post-text')) || '';
                            await savePostCardToDatabase(card, 'video', captionText, mediaUrl);
                        });

                        const applyUrl = async () => {
                            const rawUrl = urlInput.value.trim();
                            if (!rawUrl) return;
                            preview.replaceChildren();
                            const media = document.createElement('video');
                            media.src = normalizeExternalMediaUrl(rawUrl);
                            media.controls = true;
                            media.playsInline = true;
                            media.style.cssText = 'width:100%; height:auto; border-radius:8px; margin-top:8px; display:block; background:#000;';
                            preview.appendChild(media);
                            const card = editor.closest('.social-post-card');
                            const captionText = serializeRichPostElement(card?.querySelector('.post-text')) || '';
                            await savePostCardToDatabase(card, 'video', captionText, rawUrl);
                        };

                        applyBtn.addEventListener('click', applyUrl);
                        urlInput.addEventListener('keydown', (e) => {
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                applyUrl();
                            }
                        });

                        urlRow.append(urlInput, applyBtn);
                        editor.append(headerRow, optionsRow, urlRow, preview);
                    } else {
                        const chooseBtn = document.createElement('button');
                        chooseBtn.type = 'button';
                        chooseBtn.className = 'profile-feed-upload';
                        chooseBtn.textContent = `Choose ${type}`;

                        const urlRow = document.createElement('div');
                        urlRow.style.cssText = 'display:none; gap:8px; width:100%; align-items:center; margin-top:6px;';

                        const urlInput = document.createElement('input');
                        urlInput.type = 'url';
                        urlInput.className = 'profile-feed-url-input';
                        urlInput.placeholder = `Paste ${type} URL (https://...)`;
                        urlInput.setAttribute('aria-label', `Enter ${type} URL`);
                        urlInput.style.cssText = 'flex:1; min-width:0; padding:8px 10px; background:#0b0f17; border:1px solid rgba(0,240,255,0.45); border-radius:6px; color:#fff; font-size:0.85rem; outline:none;';

                        const applyBtn = document.createElement('button');
                        applyBtn.type = 'button';
                        applyBtn.className = 'profile-feed-upload';
                        applyBtn.textContent = 'Add URL';
                        applyBtn.style.cssText = 'flex-shrink:0; font-weight:700;';

                        chooseBtn.addEventListener('click', () => {
                            chooseBtn.style.display = 'none';
                            urlRow.style.display = 'flex';
                            urlInput.focus();
                        });

                        const applyUrl = async () => {
                            const rawUrl = urlInput.value.trim();
                            if (!rawUrl) return;
                            preview.replaceChildren();
                            const media = document.createElement(type === 'image' ? 'img' : type);
                            const normalizedUrl = normalizeExternalMediaUrl(rawUrl);
                            media.src = normalizedUrl;
                            media.style.cssText = 'width:100%; height:auto; border-radius:8px; margin-top:8px; display:block;';
                            if (type === 'image') {
                                media.referrerPolicy = 'no-referrer';
                                media.onerror = () => window.handleInfinityImageError(media, rawUrl);
                            }
                            if (type === 'image') {
                                media.alt = 'Post image';
                                media.style.objectFit = 'cover';
                            } else {
                                media.controls = true;
                                if (type === 'video') media.playsInline = true;
                            }
                            preview.appendChild(media);
                            const card = editor.closest('.social-post-card');
                            const captionText = serializeRichPostElement(card?.querySelector('.post-text')) || '';
                            await savePostCardToDatabase(card, type, captionText, rawUrl);
                        };

                        applyBtn.addEventListener('click', applyUrl);
                        urlInput.addEventListener('keydown', (e) => {
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                applyUrl();
                            }
                        });

                        urlRow.append(urlInput, applyBtn);
                        editor.append(prompt, chooseBtn, urlRow, preview);
                    }
                    mediaContainer.appendChild(editor);
                } else {
                    card.querySelector('.post-media-container')?.remove();
                    if (type === 'text' && caption && !card.querySelector('.profile-feed-text-actions')) {
                        const textActions = document.createElement('div');
                        textActions.className = 'profile-feed-text-actions';
                        textActions.style.cssText = 'display:flex; justify-content:flex-end; align-items:center; gap:8px; margin-top:4px;';

                        const statusLabel = document.createElement('span');
                        statusLabel.className = 'profile-feed-save-status';
                        statusLabel.style.cssText = 'font-size:0.78rem; color:#39e8f4; display:none;';

                        const saveTextBtn = document.createElement('button');
                        saveTextBtn.type = 'button';
                        saveTextBtn.className = 'profile-feed-upload';
                        saveTextBtn.textContent = 'Save Post';
                        saveTextBtn.style.cssText = 'min-height:32px; padding:6px 14px; font-size:0.82rem; font-weight:700;';

                        const persistTextPost = async () => {
                            const richContent = serializeRichPostElement(caption);
                            if (!richContent || richContent === card.dataset.lastSavedText) return;
                            saveTextBtn.disabled = true;
                            saveTextBtn.textContent = 'Saving...';
                            const saved = await savePostCardToDatabase(card, 'text', richContent, null);
                            saveTextBtn.disabled = false;
                            saveTextBtn.textContent = 'Save Post';
                            if (saved) {
                                card.dataset.lastSavedText = richContent;
                                statusLabel.textContent = 'Saved';
                                statusLabel.style.display = 'inline';
                                setTimeout(() => { statusLabel.style.display = 'none'; }, 2000);
                            }
                        };

                        saveTextBtn.addEventListener('click', (e) => {
                            e.stopPropagation();
                            void persistTextPost();
                        });
                        caption.addEventListener('blur', () => {
                            void persistTextPost();
                        });
                        caption.addEventListener('word-editor-save', () => {
                            void persistTextPost();
                        });

                        textActions.append(statusLabel, saveTextBtn);
                        card.querySelector('.post-actions')?.before(textActions);
                    }
                }

                if (type !== 'text' && caption && !caption.dataset.blurSaveBound) {
                    caption.dataset.blurSaveBound = 'true';
                    const saveMediaCaption = () => {
                        if (!card.dataset.postId) return;
                        const richContent = serializeRichPostElement(caption);
                        if (richContent === card.dataset.lastSavedCaption) return;
                        card.dataset.lastSavedCaption = richContent;
                        void savePostCardToDatabase(card, type, richContent, undefined);
                    };
                    caption.addEventListener('blur', saveMediaCaption);
                    caption.addEventListener('word-editor-save', saveMediaCaption);
                }

                card.dataset.profileEditable = 'true';
            });

            if (!feed._profileFeedEditorBound) {
                feed.addEventListener('change', handleProfileFeedMediaSelection);
                feed._profileFeedEditorBound = true;
            }
        }

        function handleProfileFeedMediaSelection(event) {
            if (!window.requireInfinityAuthForPost()) return;
            const input = event.target;
            if (!input || input.tagName !== 'INPUT' || !input.matches('.profile-feed-media-input')) return;

            const file = input.files?. [0];
            const preview = input.closest('.social-post-card')?.querySelector('.profile-feed-media-preview');
            if (!file || !preview) return;

            const mediaContainer = preview.closest('.post-media-container');
            if (mediaContainer?.dataset.previewUrl) {
                URL.revokeObjectURL(mediaContainer.dataset.previewUrl);
            }

            const url = URL.createObjectURL(file);
            if (mediaContainer) mediaContainer.dataset.previewUrl = url;
            preview.replaceChildren();

            if (input.closest('.social-post-card')?.dataset.type === 'file') {
                const link = document.createElement('a');
                link.href = url;
                link.download = file.name;
                link.textContent = file.name;
                link.style.cssText = 'display:block; padding:12px; color:#00f0ff; overflow-wrap:anywhere; text-decoration:none;';
                preview.appendChild(link);
                return;
            }

            const type = input.closest('.social-post-card')?.dataset.type;
            if (type === 'image') {
                preview.innerHTML = '<span style="font-size:0.85rem;color:#00f0ff;">Uploading image...</span>';
                window.uploadImageToImgBB(file, 'works').then((imgbbUrl) => {
                    preview.replaceChildren();
                    if (!imgbbUrl) return;
                    const media = input.ownerDocument.createElement('img');
                    media.src = imgbbUrl;
                    media.alt = file.name;
                    preview.appendChild(media);
                });
                return;
            }
            const media = input.ownerDocument.createElement(type);
            media.src = url;
            media.controls = true;
            if (type === 'video') media.playsInline = true;
            preview.appendChild(media);
        }

        initializeEditableProfileFeed(document.getElementById('userFeed'));

        function getLoggedInProfileForView() {
            try {
                const raw = localStorage.getItem('userData');
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed && parsed.profile) {
                        const p = parsed.profile;
                        const cleaned = String(p.username || '').trim().replace(/^(?:♾️|♾|∞|@)+/u, '');
                        const handle = cleaned ? '∞' + cleaned : '∞username';
                        const displayName = p.display_name || handle;
                        const initial = String(p.display_name || cleaned || parsed.user?.email || 'U').trim().charAt(0).toUpperCase() || 'U';
                        const avatarUrl = String(p.avatar_url || '').trim();
                        return { displayName, handle, initial, avatarUrl };
                    }
                }
            } catch {}
            return { displayName: 'NAME', handle: '∞username', initial: 'V', avatarUrl: '' };
        }

        function openVisitorFeedPage() {
            setHomeFeedFloatingActionsVisible(false);
            const visitorContent = document.getElementById('visitorProfileContent');
            if (!visitorContent.hasChildNodes()) {
                const profileFeed = document.getElementById('userFeedSection').cloneNode(true);
                profileFeed.id = 'visitorUserFeedSection';
                profileFeed.style.display = 'block';

                const activity = profileFeed.querySelector('#userActivitySection');
                if (activity) { activity.id = 'visitorActivitySection'; activity.style.display = 'none'; }

                const visitorFeed = profileFeed.querySelector('#userFeed');
                visitorFeed.id = 'visitorFeed';
                initializeEditableProfileFeed(visitorFeed);

                profileFeed.querySelectorAll('.profile-tab-btn').forEach(button => {
                    const filter = button.getAttribute('onclick').match(/filterUserTab\('([^']+)'/);
                    if (filter) button.setAttribute('onclick', `filterVisitorTab('${filter[1]}', this)`);
                });

                visitorContent.appendChild(profileFeed);
            }

            const userInfo = getLoggedInProfileForView();
            const profileFeed = document.getElementById('visitorUserFeedSection');
            if (profileFeed) {
                profileFeed.style.display = 'block';
                const activityTitle = profileFeed.querySelector('.profile-name-title');
                if (activityTitle && activityTitle.firstChild) {
                    activityTitle.firstChild.nodeValue = userInfo.displayName + ' ';
                }
                const handle = profileFeed.querySelector('.profile-handle');
                if (handle) handle.textContent = userInfo.handle;
                const avatarImg = profileFeed.querySelector('[data-feed-avatar-img]');
                if (avatarImg) {
                    if (userInfo.avatarUrl) {
                        avatarImg.src = userInfo.avatarUrl;
                        avatarImg.style.display = 'block';
                    } else {
                        avatarImg.removeAttribute('src');
                        avatarImg.style.display = 'none';
                        fetch('/api/profile/avatar', { credentials: 'include', cache: 'no-store' })
                            .then(r => r.ok ? r.json() : null)
                            .then(j => {
                                if (j?.success && j.data?.avatar_url) {
                                    window.applyProfileFeedAvatarToDom(j.data.avatar_url);
                                }
                            })
                            .catch(() => {});
                    }
                }

                profileFeed.querySelectorAll('.post-avatar').forEach(avatar => {
                    if (userInfo.avatarUrl) {
                        avatar.innerHTML = `<img src="${escapeHtml(userInfo.avatarUrl)}" alt="${escapeHtml(userInfo.displayName)}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block;" />`;
                        avatar.style.overflow = 'hidden';
                    } else {
                        avatar.textContent = userInfo.initial;
                    }
                });
                profileFeed.querySelectorAll('.post-author-info h4').forEach(author => {
                    if (author.firstChild) author.firstChild.nodeValue = userInfo.displayName + ' ';
                });
            }

            closeUserMenuOverlay();
            closeAllInfoHub();
            activeView = 'visitor';
            try { localStorage.setItem('infinityActivePageView', 'personal'); } catch {}
            isMarketOpen = false;
            isJobsOpen = false;
            document.getElementById('marketMatrixPage').style.display = 'none';
            const _jp = document.getElementById('jobsMatrixPage'); if (_jp) _jp.style.display = 'none';
            document.getElementById('socialMediaPage').style.display = 'none';
            document.getElementById('visitorFeedPage').style.display = 'flex';
            fetch('/api/profile/contact', { credentials: 'include', cache: 'no-store' })
                .then(r => r.ok ? r.json() : null)
                .then(j => { if (j?.success && j.data && typeof window.applyProfileContactToDom === 'function') window.applyProfileContactToDom(j.data, ['visitorUserFeedSection']); })
                .catch(() => {});
            if (typeof window.renderDbFeedInto === 'function') { void window.renderDbFeedInto('visitorFeed', 'mine'); }
            document.querySelector('.fixed-footer').style.display = 'none';
            window.scrollTo(0, 0);
            if (typeof window.checkActiveFeedShimmer === 'function') window.checkActiveFeedShimmer();
        }

        function closeVisitorFeedPage() {
            activeView = 'home';
            try { localStorage.setItem('infinityActivePageView', 'home'); } catch {}
            isMarketOpen = false;
            isJobsOpen = false;
            document.getElementById('visitorFeedPage').style.display = 'none';
            document.getElementById('marketMatrixPage').style.display = 'none';
            const _jp = document.getElementById('jobsMatrixPage'); if (_jp) _jp.style.display = 'none';
            document.getElementById('socialMediaPage').style.display = 'flex';
            document.getElementById('userProfilePage').style.display = 'none';
            const _spClose = document.getElementById('studentProfilePage'); if (_spClose) _spClose.style.display = 'none';
            (document.getElementById('personalProfilePage') || { style: {} }).style.display = 'none';
            document.getElementById('socialFeed').style.display = 'flex';
            document.getElementById('mainHeader').classList.remove('hidden');
            document.querySelector('.fixed-footer').style.display = 'flex';
            window.scrollTo(0, 0);
        }

        function filterVisitorTab(type, element) {
            document.querySelectorAll('#visitorProfileContent .profile-tab-btn').forEach(button => button.classList.remove('active'));
            if (element) element.classList.add('active');

            const visitorFeed = document.getElementById('visitorFeed');
            if (!visitorFeed) return;

            visitorFeed.classList.toggle('matrix-grid', type !== 'all');
            visitorFeed.querySelectorAll('.social-post-card').forEach(post => {
                post.style.display = type === 'all' || postCardMatchesType(post, type) ? 'flex' : 'none';
            });

            bindMatrixClickHandlers(visitorFeed);
            if (typeof window.syncProfileFeedEmptyState === 'function') {
                window.syncProfileFeedEmptyState(visitorFeed, type, false);
            }
        }

        /* Route every top-left account-menu choice to the shared login page. */
        function selectUserMenuOption(actionType) {
            const routes = {
                'User Login': '/login?type=personal',
                'Student Account': '/login?type=student',
                'Register Work': '/login?type=creator&register=true',
                'Register Business': '/login?type=business&register=true',
                'Government Portal': '/login?type=government'
            };

            const destination = routes[actionType];
            if (!destination) return;

            closeUserMenuOverlay();
            window.location.assign(destination);
        }

        window.addEventListener('message', event => {
            const workerProfileFrame = document.getElementById('workerProfileFrame');
            if (event.source === workerProfileFrame.contentWindow && event.data === 'close-worker-profile') {
                closeWorkerProfilePage();
            }
        });

        // ===== BUSINESS PROFILE ORDER MANAGEMENT FUNCTIONS =====
        function handleOrderAccept() {
            const resultMsg = document.getElementById('order-result-msg');
            const actionBtns = document.getElementById('order-action-buttons');
            const statusEl = document.querySelector('#order-received-box .business-order-status');

            if (statusEl) {
                statusEl.textContent = 'Accepted';
                statusEl.style.color = '#81c784';
                statusEl.style.borderColor = '#2e7d32';
            }

            if (actionBtns) {
                actionBtns.style.display = 'none';
            }

            resultMsg.className = 'business-order-result-msg success';
            resultMsg.innerHTML = '<i class="fa-solid fa-circle-check"></i> Order Accepted successfully!';
            resultMsg.style.display = 'block';
        }

        function handleOrderDecline() {
            const resultMsg = document.getElementById('order-result-msg');
            const actionBtns = document.getElementById('order-action-buttons');
            const deliverySection = document.getElementById('delivery-boy-section');
            const statusEl = document.querySelector('#order-received-box .business-order-status');

            if (statusEl) {
                statusEl.textContent = 'Declined';
                statusEl.style.color = '#ef9a9a';
                statusEl.style.borderColor = '#c62828';
            }

            if (actionBtns) {
                actionBtns.style.display = 'none';
            }

            if (deliverySection) {
                deliverySection.style.display = 'none';
            }

            resultMsg.className = 'business-order-result-msg declined';
            resultMsg.innerHTML = '<i class="fa-solid fa-circle-xmark"></i> Order Declined.';
            resultMsg.style.display = 'block';
        }

        function handleDeliveryBoyChange() {
            const select = document.getElementById('delivery-boy-select');
            const connectBtn = document.getElementById('btn-connect-nearer');
            const resultMsg = document.getElementById('order-result-msg');

            if (select.value === 'no') {
                connectBtn.classList.add('visible');
                resultMsg.className = 'business-order-result-msg info';
                resultMsg.innerHTML = '<i class="fa-solid fa-info-circle"></i> No delivery boy available. Connect with a nearer one.';
                resultMsg.style.display = 'block';
            } else if (select.value === 'yes') {
                connectBtn.classList.remove('visible');
                resultMsg.className = 'business-order-result-msg success';
                resultMsg.innerHTML = '<i class="fa-solid fa-motorcycle"></i> Delivery boy is available for this order.';
                resultMsg.style.display = 'block';
            } else {
                connectBtn.classList.remove('visible');
                resultMsg.style.display = 'none';
            }
        }

        function connectNearerDeliveryBoy() {
            const resultMsg = document.getElementById('order-result-msg');
            const connectBtn = document.getElementById('btn-connect-nearer');
            const select = document.getElementById('delivery-boy-select');

            resultMsg.className = 'business-order-result-msg success';
            resultMsg.innerHTML = '<i class="fa-solid fa-location-crosshairs"></i> Connected with nearer delivery boy (2.3 km away). Assigned successfully!';
            resultMsg.style.display = 'block';
            connectBtn.classList.remove('visible');
            select.value = 'yes';
            select.disabled = true;
        }

        function switchBusinessTab(tab, element) {
            // Update active button
            const businessFooterButtons = document.querySelectorAll('.business-footer-btn');
            businessFooterButtons.forEach(btn => btn.classList.remove('active'));
            if (element) element.classList.add('active');

            const homeContent = document.querySelector('#userInfoSection .business-profile-content-body');
            const staffSection = document.getElementById('businessStaffSection');
            const allItemsSection = document.getElementById('businessAllItemsSection');

            if (tab === 'home') {
                // Show home content (all business info cards)
                if (homeContent) {
                    homeContent.style.display = 'block';
                    const allCards = homeContent.querySelectorAll('.business-info-card');
                    allCards.forEach(card => card.style.display = 'block');
                }
                if (staffSection) staffSection.style.display = 'none';
                if (allItemsSection) allItemsSection.style.display = 'none';
            } else if (tab === 'staff') {
                // Hide home content, show staff section immediately below header
                if (homeContent) {
                    homeContent.style.display = 'none';
                    const allCards = homeContent.querySelectorAll('.business-info-card');
                    allCards.forEach(card => card.style.display = 'none');
                }
                if (staffSection) staffSection.style.display = 'block';
                if (allItemsSection) allItemsSection.style.display = 'none';
            }
        }
        // ── ALL ITEMS / INFO HUB INTEGRATION SCRIPT ──
        let currentAllInfoTab = 'info-view-all';
        let allInfoUploadedImgUrl = '';
        let currentEditingAllInfoCard = null;
        let infoHubUserFeedPlaceholder = null;

        const businessListingViews = {
            product: {
                info: 'info-all-list',
                catalog: 'all-product-list',
                section: 'info-view-all'
            },
            service: {
                info: 'info-services-list',
                catalog: 'all-services-list',
                section: 'info-view-services'
            },
            vacancy: {
                info: 'info-vacancies-list',
                catalog: 'all-vacancies-list',
                section: 'info-view-vacancies'
            }
        };
        let nextBusinessListingId = 0;

        function createBusinessListingCard(type, entry, view) {
            const card = document.createElement('div');
            card.className = 'item-card';
            card.dataset.businessListingId = entry.id;
            card.dataset.description = entry.description;
            card.dataset.title = `${entry.title} ${entry.subtitle} ${entry.description}`.toLowerCase();
            card.style.cssText = 'background:#1e1e24;border-radius:10px;padding:12px;border:1px solid #2e2e38;display:flex;flex-direction:column;position:relative;cursor:pointer;';

            const editButton = document.createElement('button');
            editButton.className = 'card-edit-btn';
            editButton.type = 'button';
            editButton.setAttribute('aria-label', `Edit ${type}`);
            editButton.style.cssText = 'position:absolute;top:18px;right:18px;background:rgba(0,0,0,0.75);color:#fff;border:1px solid rgba(255,255,255,0.3);border-radius:50%;width:32px;height:32px;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:5;';
            editButton.innerHTML = '<i class="fa-solid fa-pen-to-square"></i>';
            editButton.addEventListener('click', event => {
                event.stopPropagation();
                if (view === 'info') {
                    currentAllInfoTab = businessListingViews[type].section;
                    openAllInfoEditCardModal(event, editButton);
                } else if (type === 'product') {
                    openEditCardModal(event, editButton);
                } else if (type === 'service') {
                    openServiceEditCardModal(event, editButton);
                } else {
                    openVacancyEditCardModal(event, editButton);
                }
            });

            const image = document.createElement('img');
            image.className = 'item-card-img';
            image.alt = entry.title;
            image.src = entry.image;
            image.style.cssText = 'width:100%;height:130px;object-fit:cover;border-radius:8px;margin-bottom:10px;';

            const title = document.createElement('div');
            title.className = 'item-title';
            title.style.cssText = 'font-weight:bold;font-size:1rem;color:#fff;';
            title.textContent = entry.title;

            const subtitle = document.createElement('div');
            subtitle.className = 'item-sub';
            subtitle.style.cssText = 'font-size:0.85rem;color:#25d366;margin-top:4px;font-weight:600;';
            subtitle.textContent = entry.subtitle;

            if (view === 'info') card.append(editButton);
            if (type === 'product' && view === 'catalog') {
                card.classList.add('product-order-card');
                card.dataset.productKey = entry.id || `prod-${String(entry.title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
                card.style.paddingBottom = '36px';
                card.style.border = '2px solid #2e2e38';
                card.style.borderRadius = '12px';

                const tickBtn = document.createElement('button');
                tickBtn.type = 'button';
                tickBtn.className = 'product-select-tick';
                tickBtn.setAttribute('aria-label', 'Select product');
                tickBtn.style.cssText = 'position:absolute;top:8px;right:8px;width:26px;height:26px;border-radius:50%;border:1.5px solid rgba(255,255,255,0.45);background:rgba(0,0,0,0.45);color:transparent;display:flex;align-items:center;justify-content:center;font-size:0.8rem;cursor:pointer;z-index:6;';
                tickBtn.innerHTML = '';
                tickBtn.addEventListener('click', ev => toggleProductCardSelection(ev, tickBtn));

                const qtyWrap = document.createElement('div');
                qtyWrap.className = 'product-qty-controls';
                qtyWrap.style.cssText = 'position:absolute;bottom:8px;right:8px;display:flex;align-items:center;gap:6px;z-index:6;';
                qtyWrap.addEventListener('click', ev => ev.stopPropagation());

                const qtyBadge = document.createElement('span');
                qtyBadge.className = 'product-qty-badge';
                qtyBadge.style.cssText = 'display:none;background:rgba(34,197,94,0.18);border:1px solid #22c55e;color:#4ade80;font-size:0.78rem;font-weight:800;padding:2px 7px;border-radius:999px;';
                qtyBadge.textContent = '0';

                const plusBtn = document.createElement('button');
                plusBtn.type = 'button';
                plusBtn.className = 'product-qty-plus-btn';
                plusBtn.setAttribute('aria-label', 'Increase quantity');
                plusBtn.style.cssText = 'width:28px;height:28px;border-radius:50%;border:none;background:transparent;color:#4ade80;font-size:1.35rem;font-weight:800;line-height:1;display:flex;align-items:center;justify-content:center;cursor:pointer;';
                plusBtn.innerHTML = '<i class="fa-solid fa-plus"></i>';
                plusBtn.addEventListener('click', ev => incrementProductCardQty(ev, plusBtn));

                qtyWrap.append(qtyBadge, plusBtn);
                card.append(tickBtn, image, title, subtitle, qtyWrap);
                if (typeof applyProductCardCartVisual === 'function') {
                    applyProductCardCartVisual(card);
                }
            } else if (type === 'service' && view === 'catalog') {
                card.classList.add('service-order-card');
                card.dataset.serviceKey = entry.id || `svc-${String(entry.title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
                card.style.paddingBottom = '36px';
                card.style.border = '2px solid #2e2e38';
                card.style.borderRadius = '12px';

                const tickBtn = document.createElement('button');
                tickBtn.type = 'button';
                tickBtn.className = 'service-select-tick';
                tickBtn.setAttribute('aria-label', 'Select service');
                tickBtn.style.cssText = 'position:absolute;top:8px;right:8px;width:26px;height:26px;border-radius:50%;border:1.5px solid rgba(255,255,255,0.45);background:rgba(0,0,0,0.45);color:transparent;display:flex;align-items:center;justify-content:center;font-size:0.8rem;cursor:pointer;z-index:6;';
                tickBtn.innerHTML = '';
                tickBtn.addEventListener('click', ev => toggleServiceCardSelection(ev, tickBtn));

                const qtyWrap = document.createElement('div');
                qtyWrap.className = 'service-qty-controls';
                qtyWrap.style.cssText = 'position:absolute;bottom:8px;right:8px;display:flex;align-items:center;gap:6px;z-index:6;';
                qtyWrap.addEventListener('click', ev => ev.stopPropagation());

                const qtyBadge = document.createElement('span');
                qtyBadge.className = 'service-qty-badge';
                qtyBadge.style.cssText = 'display:none;background:rgba(34,197,94,0.18);border:1px solid #22c55e;color:#4ade80;font-size:0.78rem;font-weight:800;padding:2px 7px;border-radius:999px;';
                qtyBadge.textContent = '0';

                const plusBtn = document.createElement('button');
                plusBtn.type = 'button';
                plusBtn.className = 'service-qty-plus-btn';
                plusBtn.setAttribute('aria-label', 'Increase quantity');
                plusBtn.style.cssText = 'width:28px;height:28px;border-radius:50%;border:none;background:transparent;color:#4ade80;font-size:1.35rem;font-weight:800;line-height:1;display:flex;align-items:center;justify-content:center;cursor:pointer;';
                plusBtn.innerHTML = '<i class="fa-solid fa-plus"></i>';
                plusBtn.addEventListener('click', ev => incrementServiceCardQty(ev, plusBtn));

                qtyWrap.append(qtyBadge, plusBtn);
                card.append(tickBtn, image, title, subtitle, qtyWrap);
                if (typeof applyServiceCardCartVisual === 'function') {
                    applyServiceCardCartVisual(card);
                }
            } else {
                card.append(image, title, subtitle);
            }
            card.addEventListener('click', () => {
                const currentTitle = title.textContent;
                const currentSubtitle = subtitle.textContent;
                const currentImage = image.src;
                if (view === 'info') {
                    openAllInfoItemDetails(currentTitle, currentSubtitle, card.dataset.description, currentImage);
                } else if (type === 'product') {
                    openItemDetails(currentTitle, currentSubtitle, card.dataset.description, currentImage);
                } else if (type === 'service') {
                    openServiceItemDetails(currentTitle, currentSubtitle, card.dataset.description, currentImage);
                } else {
                    openVacancyItemDetails(currentTitle, currentSubtitle, card.dataset.description, currentImage);
                }
            });
            return card;
        }

        function addBusinessListing(type, title, subtitle, description, image, explicitId = '') {
            const views = businessListingViews[type];
            if (!views) throw new Error(`Unknown business listing type: ${type}`);
            const listingId = explicitId || `business-listing-${++nextBusinessListingId}`;
            const entry = {
                id: listingId,
                title,
                subtitle,
                description,
                image
            };
            const infoContainer = document.getElementById(views.info);
            if (infoContainer && !infoContainer.querySelector(`.item-card[data-business-listing-id="${listingId}"]`)) {
                infoContainer.appendChild(createBusinessListingCard(type, entry, 'info'));
            }
            const catalogContainer = document.getElementById(views.catalog);
            if (catalogContainer && !catalogContainer.querySelector(`.item-card[data-business-listing-id="${listingId}"]`)) {
                catalogContainer.appendChild(createBusinessListingCard(type, entry, 'catalog'));
            }
            filterAllInfoItems();
            if (type === 'product') filterProductItems();
            else if (type === 'service') filterServiceItems();
            else filterVacancyItems();
            return entry.id;
        }

        function syncBusinessListingEdit(card, type, title, subtitle, description, image, syncHomePostMedia = true) {
            const id = card && card.dataset.businessListingId;
            if (!id) return;
            document.querySelectorAll(`.item-card[data-business-listing-id="${id}"]`).forEach(mirror => {
                mirror.dataset.description = description;
                mirror.dataset.title = `${title} ${subtitle} ${description}`.toLowerCase();
                mirror.querySelector('.item-title').textContent = title;
                mirror.querySelector('.item-sub').textContent = subtitle;
                mirror.querySelector('.item-card-img').src = image;
                mirror.querySelector('.item-card-img').alt = title;
            });

            const linkedPost = Array.from(document.querySelectorAll('#socialFeed .social-post-card[data-business-listing-id]'))
                .find(post => post.dataset.businessListingId === id);
            if (linkedPost) {
                linkedPost.dataset.postCaption = description;
                if (syncHomePostMedia) linkedPost.dataset.postMediaUrl = image;
                linkedPost.querySelector('.post-text').textContent = description;
                const postMediaUrl = linkedPost.dataset.postMediaUrl;
                if (!postMediaUrl) {
                    linkedPost.querySelector('.post-media-container')?.remove();
                } else {
                    let mediaContainer = linkedPost.querySelector('.post-media-container');
                    if (!mediaContainer) {
                        mediaContainer = document.createElement('div');
                        mediaContainer.className = 'post-media-container';
                        linkedPost.querySelector('.post-actions').before(mediaContainer);
                    }
                    let postImage = mediaContainer.querySelector('img');
                    if (!postImage) {
                        postImage = document.createElement('img');
                        postImage.alt = title;
                        mediaContainer.replaceChildren(postImage);
                    }
                    postImage.src = postMediaUrl;
                    postImage.alt = title;
                }
            }
            filterAllInfoItems();
            if (type === 'product') filterProductItems();
            else if (type === 'service') filterServiceItems();
            else filterVacancyItems();
        }

        function moveUserFeedToInfoHub() {
            const userFeedSection = document.getElementById('userFeedSection');
            const mainContainer = document.querySelector('#allInfoHubOverlay .main-container');

            if (!userFeedSection || !mainContainer) {
                console.error('Unable to move the user feed into the Info Hub: required element is missing.');
                return null;
            }

            if (!infoHubUserFeedPlaceholder) {
                infoHubUserFeedPlaceholder = document.createComment('userFeedSection original position');
                userFeedSection.parentNode.insertBefore(infoHubUserFeedPlaceholder, userFeedSection);
            }

            mainContainer.appendChild(userFeedSection);
            return userFeedSection;
        }

        function restoreUserFeedFromInfoHub() {
            const userFeedSection = document.getElementById('userFeedSection');
            if (userFeedSection && infoHubUserFeedPlaceholder && infoHubUserFeedPlaceholder.parentNode) {
                infoHubUserFeedPlaceholder.parentNode.insertBefore(userFeedSection, infoHubUserFeedPlaceholder);
                infoHubUserFeedPlaceholder.remove();
                infoHubUserFeedPlaceholder = null;
            }
        }

        function setAllInfoHubReadOnly(overlay, isReadOnly) {
            if (!overlay) return;
            overlay.querySelectorAll('.btn-add-action, [onclick*="handleAllInfoTopAddButtonClick"], [onclick*="openAllInfoAddModal"], [onclick*="EditCard"], [onclick*="editCard"], .edit-card-btn, .fa-pen-to-square').forEach(el => {
                const target = el.tagName === 'I' ? (el.closest('button') || el) : el;
                if (target) {
                    target.disabled = isReadOnly;
                    target.style.display = isReadOnly ? 'none' : '';
                }
            });
        }

        function exitAllInfoHubToBusinessTab(tabName) {
            closeAllInfoHub();
            const apOverlay = document.getElementById('authorProfileOverlay');
            if (apOverlay && apOverlay.style.display !== 'none' && typeof window.__activeClonedBizTabSwitch === 'function') {
                window.__activeClonedBizTabSwitch(tabName === 'staff' ? 'staff' : 'home');
                return;
            }
            const targetBtn = document.getElementById(tabName === 'staff' ? 'btn-business-staff' : 'btn-business-home');
            if (typeof switchBusinessTab === 'function') {
                switchBusinessTab(tabName === 'staff' ? 'staff' : 'home', targetBtn);
            }
        }
        window.exitAllInfoHubToBusinessTab = exitAllInfoHubToBusinessTab;

        function openBusinessFeedFromInfoHub() {
            const overlay = document.getElementById('allInfoHubOverlay');
            const isReadOnly = Boolean(overlay && overlay.dataset.readonlyAuthorId);
            closeAllInfoHub();
            if (isReadOnly) {
                if (typeof window.switchAuthorProfileTab === 'function') {
                    window.switchAuthorProfileTab('feed', document.getElementById('apTabFeed'));
                }
                return;
            }
            const feedBtn = document.querySelector('#userProfilePage > .company-category-header .company-cat-btn:nth-child(2)');
            if (typeof switchUserCategory === 'function') {
                switchUserCategory('feed', feedBtn);
            }
        }
        window.openBusinessFeedFromInfoHub = openBusinessFeedFromInfoHub;

        async function renderBusinessAllItemsProductFeed(targetUserId) {
            const container = document.getElementById('businessAllItemsProductFeed');
            if (!container) return;
            const uid = String(targetUserId || getBusinessCatalogUserId() || '').trim();
            const seenIds = new Set();
            const frag = document.createDocumentFragment();

            if (uid) {
                if (window.__infinityCache && window.__infinityCache.allHomeLoaded && typeof buildDbPostCard === 'function') {
                    const authorPosts = window.__infinityCache.postsByAuthorId.get(uid) || [];
                    authorPosts.forEach(post => {
                        const typeTokens = [
                            ...String(post?.type || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean),
                            ...(Array.isArray(post?.types) ? post.types.map(t => String(t).toLowerCase().trim()).filter(Boolean) : [])
                        ];
                        if (!typeTokens.includes('product')) return;
                        if (post && post.id) seenIds.add(String(post.id));
                        const card = buildDbPostCard(post);
                        if (typeof syncFeedProductCardSelection === 'function') {
                            syncFeedProductCardSelection(card);
                        }
                        frag.appendChild(card);
                    });
                } else {
                    try {
                        const res = await fetch(`/api/posts/feed?feed_type=author&author_id=${encodeURIComponent(uid)}&post_type=product&limit=all`, {
                            credentials: 'include',
                            cache: 'no-store'
                        });
                        if (res.ok) {
                            const json = await res.json();
                            if (json && json.success && Array.isArray(json.data) && typeof buildDbPostCard === 'function') {
                                json.data.forEach(post => {
                                    if (post && post.id) seenIds.add(String(post.id));
                                    const card = buildDbPostCard(post);
                                    if (typeof syncFeedProductCardSelection === 'function') {
                                        syncFeedProductCardSelection(card);
                                    }
                                    frag.appendChild(card);
                                });
                            }
                        }
                    } catch (err) {
                        console.warn('Could not load business product posts:', err);
                    }
                }
            }

            // Also include any matching product posts already in #socialFeed for this business owner
            const socialFeed = document.getElementById('socialFeed');
            if (socialFeed) {
                socialFeed.querySelectorAll('.social-post-card.product-post-card:not(.service-post-card)').forEach(srcCard => {
                    const cardAuthorId = String(srcCard.dataset.authorId || '').trim();
                    if (uid && cardAuthorId && cardAuthorId !== uid) return;
                    if (uid && !cardAuthorId) return;
                    const pid = String(srcCard.dataset.postId || '').trim();
                    if (pid && seenIds.has(pid)) return;
                    if (pid) seenIds.add(pid);
                    const clone = srcCard.cloneNode(true);
                    if (typeof syncFeedProductCardSelection === 'function') {
                        syncFeedProductCardSelection(clone);
                    }
                    frag.appendChild(clone);
                });
            }

            container.replaceChildren(frag);
            if (typeof filterAllInfoItems === 'function') {
                filterAllInfoItems();
            }
        }
        window.renderBusinessAllItemsProductFeed = renderBusinessAllItemsProductFeed;

        function handleAllInfoFloatingCartClick() {
            if (typeof currentAllInfoTab !== 'undefined' && currentAllInfoTab === 'info-view-services') {
                if (typeof openServiceConfirmationPage === 'function') openServiceConfirmationPage();
            } else {
                if (typeof openOrderConfirmationPage === 'function') openOrderConfirmationPage();
            }
        }
        window.handleAllInfoFloatingCartClick = handleAllInfoFloatingCartClick;

        async function renderBusinessAllItemsServiceFeed(targetUserId) {
            const container = document.getElementById('businessAllItemsServiceFeed');
            if (!container) return;
            const uid = String(targetUserId || getBusinessCatalogUserId() || '').trim();
            const seenIds = new Set();
            const frag = document.createDocumentFragment();

            if (uid) {
                if (window.__infinityCache && window.__infinityCache.allHomeLoaded && typeof buildDbPostCard === 'function') {
                    const authorPosts = window.__infinityCache.postsByAuthorId.get(uid) || [];
                    authorPosts.forEach(post => {
                        const typeTokens = [
                            ...String(post?.type || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean),
                            ...(Array.isArray(post?.types) ? post.types.map(t => String(t).toLowerCase().trim()).filter(Boolean) : [])
                        ];
                        if (!typeTokens.includes('service')) return;
                        if (post && post.id) seenIds.add(String(post.id));
                        const card = buildDbPostCard(post);
                        if (typeof syncFeedProductCardSelection === 'function') syncFeedProductCardSelection(card);
                        frag.appendChild(card);
                    });
                } else {
                    try {
                        const res = await fetch(`/api/posts/feed?feed_type=author&author_id=${encodeURIComponent(uid)}&post_type=service&limit=all`, {
                            credentials: 'include',
                            cache: 'no-store'
                        });
                        if (res.ok) {
                            const json = await res.json();
                            if (json && json.success && Array.isArray(json.data) && typeof buildDbPostCard === 'function') {
                                json.data.forEach(post => {
                                    if (post && post.id) seenIds.add(String(post.id));
                                    const card = buildDbPostCard(post);
                                    if (typeof syncFeedProductCardSelection === 'function') syncFeedProductCardSelection(card);
                                    frag.appendChild(card);
                                });
                            }
                        }
                    } catch {}
                }
            }

            const socialFeed = document.getElementById('socialFeed');
            if (socialFeed) {
                socialFeed.querySelectorAll('.social-post-card.service-post-card').forEach(srcCard => {
                    const cardAuthorId = String(srcCard.dataset.authorId || '').trim();
                    if (uid && cardAuthorId && cardAuthorId !== uid) return;
                    if (uid && !cardAuthorId) return;
                    const pid = String(srcCard.dataset.postId || '').trim();
                    if (pid && seenIds.has(pid)) return;
                    if (pid) seenIds.add(pid);
                    const clone = srcCard.cloneNode(true);
                    if (typeof syncFeedProductCardSelection === 'function') syncFeedProductCardSelection(clone);
                    frag.appendChild(clone);
                });
            }

            container.replaceChildren(frag);
            if (typeof filterAllInfoItems === 'function') filterAllInfoItems();
        }
        window.renderBusinessAllItemsServiceFeed = renderBusinessAllItemsServiceFeed;

        async function openAllInfoHub(options) {
            const overlay = document.getElementById('allInfoHubOverlay');
            if (!overlay) return;
            const targetUid = options && options.userId ? String(options.userId) : '';
            const isReadOnly = Boolean(options && options.readonly && targetUid);
            const requestedTab = options && options.initialTab ? String(options.initialTab) : 'info-view-all';
            const tabBtnMap = {
                'info-view-all': 'btn-info-tab-all',
                'info-view-services': 'btn-info-tab-services',
                'info-view-vacancies': 'btn-info-tab-vacancies'
            };
            const targetTab = tabBtnMap[requestedTab] ? requestedTab : 'info-view-all';
            const targetTabBtn = document.getElementById(tabBtnMap[targetTab]);
            if (typeof switchAllInfoTab === 'function') {
                switchAllInfoTab(targetTab, targetTabBtn);
            }

            if (isReadOnly) {
                overlay.style.zIndex = '4700';
                overlay.dataset.readonlyAuthorId = targetUid;
                overlay.style.display = 'block';
                setAllInfoHubReadOnly(overlay, true);
                            void renderBusinessAllItemsProductFeed(targetUid);
                            void renderBusinessAllItemsServiceFeed(targetUid);
                document.querySelectorAll('#allInfoHubOverlay [data-business-listing-id]').forEach(el => el.remove());
                try {
                    const res = await fetch('/api/business/catalog?user_id=' + encodeURIComponent(targetUid), { credentials: 'include', cache: 'no-store' });
                    if (res.ok) {
                        const json = await res.json();
                        const defaultImg = 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=500&q=80';
                        if (json?.success && Array.isArray(json.data)) {
                            json.data.forEach(item => {
                                if (!item || !item.id || !item.item_type) return;
                                addBusinessListing(item.item_type, item.title || '', item.subtitle || '', item.description || '', item.image_url || defaultImg, item.id);
                            });
                            setAllInfoHubReadOnly(overlay, true);
                        }
                    }
                } catch {}
            } else {
                const wasReadOnly = Boolean(overlay.dataset.readonlyAuthorId);
                delete overlay.dataset.readonlyAuthorId;
                overlay.style.zIndex = '4500';
                setAllInfoHubReadOnly(overlay, false);
                overlay.style.display = 'block';
                if (typeof window.loadBusinessCatalogFromDatabase === 'function') {
                    void window.loadBusinessCatalogFromDatabase();
                }
                void renderBusinessAllItemsProductFeed(targetUid || getBusinessCatalogUserId());
                void renderBusinessAllItemsServiceFeed(targetUid || getBusinessCatalogUserId());
            }
            window.scrollTo(0, 0);
        }

        function closeAllInfoHub() {
            restoreUserFeedFromInfoHub();
            const overlay = document.getElementById('allInfoHubOverlay');
            if (overlay) {
                const wasReadOnly = Boolean(overlay.dataset.readonlyAuthorId);
                delete overlay.dataset.readonlyAuthorId;
                overlay.style.zIndex = '4500';
                setAllInfoHubReadOnly(overlay, false);
                overlay.style.display = 'none';
                if (wasReadOnly && typeof window.loadBusinessCatalogFromDatabase === 'function') {
                    void window.loadBusinessCatalogFromDatabase();
                }
            }
        }

        function switchAllInfoTab(viewId, btnElement) {
            currentAllInfoTab = viewId;
            const cartWrap = document.getElementById('allInfoFloatingCartWrap');
            if (cartWrap) cartWrap.style.display = (viewId === 'info-view-all' || viewId === 'info-view-services') ? 'flex' : 'none';
            if (viewId === 'info-view-services' && typeof updateServiceCartBadge === 'function') updateServiceCartBadge();
            else if (viewId === 'info-view-all' && typeof updateProductCartBadge === 'function') updateProductCartBadge();
            document.querySelectorAll('#allInfoHubOverlay .view-section').forEach(section => {
                section.classList.remove('active');
                section.style.display = 'none';
            });
            document.querySelectorAll('#allInfoHubOverlay .footer-btn').forEach(btn => {
                btn.classList.remove('active');
                btn.style.color = '#777788';
                btn.style.borderTop = 'none';
            });

            const targetSection = document.getElementById(viewId);
            if (targetSection) {
                targetSection.classList.add('active');
                targetSection.style.display = 'block';
            }

            if (btnElement) {
                btnElement.classList.add('active');
                btnElement.style.color = '#4da6ff';
                btnElement.style.borderTop = '3px solid #4da6ff';
            }

            closeAllInfoItemDetails();
            filterAllInfoItems();
        }

        function handleAllInfoTopAddButtonClick() {
            if (currentAllInfoTab === 'info-view-all' || currentAllInfoTab === 'info-view-services') {
                if (typeof openPostCreatorModal === 'function') {
                    openPostCreatorModal();
                    const typeSel = document.getElementById('newPostType');
                    if (typeSel) {
                        typeSel.value = currentAllInfoTab === 'info-view-services' ? 'service' : 'product';
                        if (typeof window.toggleNewPostMediaInputs === 'function') window.toggleNewPostMediaInputs();
                    }
                    const authorSel = document.getElementById('newPostAuthorSelect');
                    if (authorSel && authorSel.querySelector('option[value="business"]')) {
                        authorSel.value = 'business';
                        const selectedOpt = authorSel.options[authorSel.selectedIndex];
                        const authorInput = document.getElementById('newPostAuthor');
                        if (authorInput && selectedOpt && selectedOpt.dataset.username) {
                            authorInput.value = selectedOpt.dataset.username;
                        }
                    }
                }
                return;
            }
            currentEditingAllInfoCard = null;
            allInfoUploadedImgUrl = '';

            const titleText = document.getElementById('all-info-modal-title-text');
            const submitBtn = document.getElementById('all-info-modal-submit-btn');
            const container = document.getElementById('all-info-dynamic-form-fields');

            submitBtn.innerText = 'Add Entry';

            if (currentAllInfoTab === 'info-view-all') {
                titleText.innerText = 'Add New Item';
                container.innerHTML = `
            <div class="form-group" style="margin-bottom:12px;"><label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Item Name / Title</label><input type="text" id="ai-field-1" placeholder="e.g. Water Pump 1HP" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;"></div>
            <div class="form-group" style="margin-bottom:12px;"><label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Price / Subtitle</label><input type="text" id="ai-field-2" placeholder="e.g. Product • ₹4,500" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;"></div>
            <div class="form-group" style="margin-bottom:12px;"><label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Description</label><textarea id="ai-field-3" rows="3" placeholder="Enter item details..." style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;"></textarea></div>
            <div class="form-group" style="margin-bottom:12px;"><label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Upload Image (Optional)</label><input type="file" accept="image/*" onchange="handleAllInfoImageUpload(event)" style="width:100%; color:#fff;"></div>
        `;
            } else if (currentAllInfoTab === 'info-view-services') {
                titleText.innerText = 'Add New Service';
                container.innerHTML = `
            <div class="form-group" style="margin-bottom:12px;"><label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Service Name</label><input type="text" id="ai-field-1" placeholder="e.g. Electrical Fitting" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;"></div>
            <div class="form-group" style="margin-bottom:12px;"><label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Service Type</label><input type="text" id="ai-field-2" placeholder="e.g. Electrical Maintenance" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;"></div>
            <div class="form-group" style="margin-bottom:12px;"><label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Description & Scope</label><textarea id="ai-field-3" rows="3" placeholder="Enter service details..." style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;"></textarea></div>
            <div class="form-group" style="margin-bottom:12px;"><label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Upload Image (Optional)</label><input type="file" accept="image/*" onchange="handleAllInfoImageUpload(event)" style="width:100%; color:#fff;"></div>
        `;
            } else {
                titleText.innerText = 'Add New Vacancy';
                container.innerHTML = `
            <div class="form-group" style="margin-bottom:12px;"><label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Job Title / Role</label><input type="text" id="ai-field-1" placeholder="e.g. Store Helper" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;"></div>
            <div class="form-group" style="margin-bottom:12px;"><label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Salary</label><input type="text" id="ai-field-2" placeholder="e.g. Salary: ₹15,000 / month" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;"></div>
            <div class="form-group" style="margin-bottom:12px;"><label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Eligibility & Responsibilities</label><textarea id="ai-field-3" rows="3" placeholder="e.g. 10th Pass required..." style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;"></textarea></div>
            <div class="form-group" style="margin-bottom:12px;"><label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Upload Image (Optional)</label><input type="file" accept="image/*" onchange="handleAllInfoImageUpload(event)" style="width:100%; color:#fff;"></div>
        `;
            }

            document.getElementById('all-info-add-modal').style.display = 'flex';
        }

        function getBusinessCatalogUserId() {
            try {
                const sessions = JSON.parse(localStorage.getItem('infinityAccountSessions') || '{}') || {};
                if (sessions.business && sessions.business.profile && sessions.business.profile.id) {
                    return String(sessions.business.profile.id);
                }
                const userData = JSON.parse(localStorage.getItem('userData') || 'null');
                if (userData && userData.profile && userData.profile.id) {
                    return String(userData.profile.id);
                }
            } catch {}
            return null;
        }

        async function handleAllInfoImageUpload(event) {
            const file = event.target.files[0];
            if (!file) return;
            try {
                const fd = new FormData();
                fd.append('file', file);
                fd.append('folder', 'works');
                const uid = getBusinessCatalogUserId();
                if (uid) fd.append('user_id', uid);
                const res = await fetch('/api/worker/upload', {
                    method: 'POST',
                    credentials: 'include',
                    body: fd
                });
                if (res.ok) {
                    const json = await res.json();
                    if (json && json.success && json.data && json.data.url) {
                        allInfoUploadedImgUrl = json.data.url;
                        return;
                    }
                }
            } catch {}
            const reader = new FileReader();
            reader.onload = function(e) {
                allInfoUploadedImgUrl = e.target.result;
            };
            reader.readAsDataURL(file);
        }

        function closeAllInfoAddModal() {
            document.getElementById('all-info-add-modal').style.display = 'none';
        }

        async function submitNewAllInfoItem() {
            const val1 = document.getElementById('ai-field-1').value.trim();
            const val2 = document.getElementById('ai-field-2').value.trim();
            const val3 = document.getElementById('ai-field-3').value.trim();

            if (!val1) {
                alert('Please fill out the title/name.');
                return;
            }

            const title = val1;
            let sub = val2 || (currentAllInfoTab === 'info-view-services' ? 'Service' : 'No price specified');
            if (currentAllInfoTab === 'info-view-vacancies' && val2 && !/^salary\b/i.test(val2)) {
                const salary = val2.replace(/^₹\s*/, '').replace(/\s*\/\s*month$/i, '');
                sub = `Salary: ₹${salary} / month`;
            }
            const desc = val3 || 'No description added.';
            const defaultImg = 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=500&q=80';
            const img = allInfoUploadedImgUrl || defaultImg;
            const type = currentAllInfoTab === 'info-view-services' ? 'service' :
                currentAllInfoTab === 'info-view-vacancies' ? 'vacancy' : 'product';

            const submitBtn = document.getElementById('all-info-modal-submit-btn');
            if (submitBtn) submitBtn.disabled = true;

            try {
                if (currentEditingAllInfoCard) {
                    currentEditingAllInfoCard.setAttribute('data-title', title.toLowerCase());
                    currentEditingAllInfoCard.querySelector('.item-title').innerText = title;
                    currentEditingAllInfoCard.querySelector('.item-sub').innerText = sub;
                    const currentImg = allInfoUploadedImgUrl || currentEditingAllInfoCard.querySelector('.item-card-img').src;
                    currentEditingAllInfoCard.querySelector('.item-card-img').src = currentImg;
                    currentEditingAllInfoCard.dataset.description = desc;
                    currentEditingAllInfoCard.onclick = () => openAllInfoItemDetails(title, sub, desc, currentImg);
                    syncBusinessListingEdit(currentEditingAllInfoCard, type, title, sub, desc, currentImg);

                    const existingId = currentEditingAllInfoCard.dataset.businessListingId || '';
                    const isUuidId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(existingId);
                    if (isUuidId) {
                        await fetch('/api/business/catalog', {
                            method: 'PUT',
                            credentials: 'include',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                id: existingId,
                                item_type: type,
                                title,
                                subtitle: sub,
                                description: desc,
                                image_url: currentImg
                            })
                        });
                    } else {
                        let resolvedId = existingId;
                        const res = await fetch('/api/business/catalog', {
                            method: 'POST',
                            credentials: 'include',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                user_id: getBusinessCatalogUserId(),
                                item_type: type,
                                title,
                                subtitle: sub,
                                description: desc,
                                image_url: currentImg
                            })
                        });
                        if (res.ok) {
                            const json = await res.json().catch(() => ({}));
                            if (json?.data?.id) {
                                resolvedId = json.data.id;
                            }
                        }
                        if (!resolvedId) {
                            resolvedId = `business-listing-${++nextBusinessListingId}`;
                        }
                        if (existingId && existingId !== resolvedId) {
                            document.querySelectorAll(`.item-card[data-business-listing-id="${existingId}"]`).forEach(el => {
                                el.dataset.businessListingId = resolvedId;
                            });
                        }
                        currentEditingAllInfoCard.dataset.businessListingId = resolvedId;
                        addBusinessListing(type, title, sub, desc, currentImg, resolvedId);
                        syncBusinessListingEdit(currentEditingAllInfoCard, type, title, sub, desc, currentImg);
                    }
                } else {
                    let createdId = '';
                    const res = await fetch('/api/business/catalog', {
                        method: 'POST',
                        credentials: 'include',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            user_id: getBusinessCatalogUserId(),
                            item_type: type,
                            title,
                            subtitle: sub,
                            description: desc,
                            image_url: img
                        })
                    });
                    if (res.ok) {
                        const json = await res.json().catch(() => ({}));
                        if (json?.data?.id) createdId = json.data.id;
                    }
                    addBusinessListing(type, title, sub, desc, img, createdId);
                }
            } catch (err) {
                console.error('Could not save business catalog item:', err);
            } finally {
                if (submitBtn) submitBtn.disabled = false;
            }

            closeAllInfoAddModal();
            filterAllInfoItems();
        }

        function syncBusinessInfoCardsToJobsCatalog(onlyType) {
            const types = onlyType && businessListingViews[onlyType] ? [onlyType] : Object.keys(businessListingViews);
            const defaultImg = 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=500&q=80';
            types.forEach(t => {
                const views = businessListingViews[t];
                const infoContainer = document.getElementById(views.info);
                const catalogContainer = document.getElementById(views.catalog);
                if (!infoContainer || !catalogContainer) return;
                infoContainer.querySelectorAll('.item-card[data-business-listing-id]').forEach(card => {
                    const id = card.dataset.businessListingId;
                    if (!id) return;
                    if (catalogContainer.querySelector(`.item-card[data-business-listing-id="${id}"]`)) return;
                    const entry = {
                        id,
                        title: card.querySelector('.item-title')?.textContent?.trim() || '',
                        subtitle: card.querySelector('.item-sub')?.textContent?.trim() || '',
                        description: card.dataset.description || '',
                        image: card.querySelector('.item-card-img')?.src || defaultImg
                    };
                    catalogContainer.appendChild(createBusinessListingCard(t, entry, 'catalog'));
                });
            });
        }

        window.loadJobsCatalogFromDatabase = async function (onlyType) {
            try {
                const targetType = onlyType && businessListingViews[onlyType] ? onlyType : '';
                const url = targetType
                    ? '/api/business/catalog?all=true&item_type=' + encodeURIComponent(targetType)
                    : '/api/business/catalog?all=true';
                const res = await fetch(url, {
                    credentials: 'include',
                    cache: 'no-store'
                });
                if (!res.ok) return;
                const json = await res.json();
                if (!json || !json.success || !Array.isArray(json.data)) return;

                const typesToClear = targetType ? [targetType] : Object.keys(businessListingViews);
                typesToClear.forEach(t => {
                    const c = document.getElementById(businessListingViews[t].catalog);
                    if (c) c.querySelectorAll('[data-business-listing-id]').forEach(el => el.remove());
                });

                const defaultImg = 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=500&q=80';
                json.data.forEach(item => {
                    if (!item || !item.id || !item.item_type) return;
                    const views = businessListingViews[item.item_type];
                    if (!views) return;
                    if (targetType && item.item_type !== targetType) return;
                    const catalogContainer = document.getElementById(views.catalog);
                    if (!catalogContainer) return;
                    if (catalogContainer.querySelector(`.item-card[data-business-listing-id="${item.id}"]`)) return;
                    const entry = {
                        id: item.id,
                        title: item.title || '',
                        subtitle: item.subtitle || '',
                        description: item.description || '',
                        image: item.image_url || defaultImg
                    };
                    catalogContainer.appendChild(createBusinessListingCard(item.item_type, entry, 'catalog'));
                });

                syncBusinessInfoCardsToJobsCatalog(targetType);
                if (!targetType || targetType === 'product') filterProductItems();
                if (!targetType || targetType === 'service') filterServiceItems();
                if (!targetType || targetType === 'vacancy') filterVacancyItems();
            } catch (err) {
                console.warn('Could not load jobs catalog items:', err);
            }
        };

        window.loadBusinessCatalogFromDatabase = async function () {
            try {
                const catalogUid = getBusinessCatalogUserId();
                if (!catalogUid) return;
                document.querySelectorAll('#allInfoHubOverlay [data-business-listing-id]').forEach(el => el.remove());
                const res = await fetch('/api/business/catalog?user_id=' + encodeURIComponent(catalogUid), {
                    credentials: 'include',
                    cache: 'no-store'
                });
                if (!res.ok) return;
                const json = await res.json();
                if (!json || !json.success || !Array.isArray(json.data)) return;
                const defaultImg = 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=500&q=80';
                json.data.forEach(item => {
                    if (!item || !item.id || !item.item_type) return;
                    addBusinessListing(
                        item.item_type,
                        item.title || '',
                        item.subtitle || '',
                        item.description || '',
                        item.image_url || defaultImg,
                        item.id
                    );
                });
            } catch (err) {
                console.warn('Could not load business catalog items:', err);
            }
        };

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => {
                void window.loadBusinessCatalogFromDatabase();
                void window.loadJobsCatalogFromDatabase();
            });
        } else {
            void window.loadBusinessCatalogFromDatabase();
            void window.loadJobsCatalogFromDatabase();
        }

        function openAllInfoEditCardModal(e, btn) {
            e.stopPropagation();
            currentEditingAllInfoCard = btn.closest('.item-card');

            const titleText = document.getElementById('all-info-modal-title-text');
            const submitBtn = document.getElementById('all-info-modal-submit-btn');
            const container = document.getElementById('all-info-dynamic-form-fields');

            titleText.innerText = 'Edit Entry';
            submitBtn.innerText = 'Save Changes';

            const currentTitle = currentEditingAllInfoCard.querySelector('.item-title').innerText;
            const currentSub = currentEditingAllInfoCard.querySelector('.item-sub').innerText;
            const currentImg = currentEditingAllInfoCard.querySelector('.item-card-img').src;
            const currentDescription = currentEditingAllInfoCard.dataset.description || '';
            allInfoUploadedImgUrl = currentImg;

            container.innerHTML = `
        <div class="form-group" style="margin-bottom:12px;"><label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Title</label><input type="text" id="ai-field-1" value="${currentTitle}" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;"></div>
        <div class="form-group" style="margin-bottom:12px;"><label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Subtitle / Details</label><input type="text" id="ai-field-2" value="${currentSub}" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;"></div>
        <div class="form-group" style="margin-bottom:12px;"><label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Description</label><textarea id="ai-field-3" rows="3" style="width:100%; padding:10px; background:#24242c; border:1px solid #333340; color:#fff; border-radius:6px; outline:none;">${escapeHtml(currentDescription)}</textarea></div>
        <div class="form-group" style="margin-bottom:12px;"><label style="display:block; font-size:0.85rem; font-weight:600; color:#a0a0b0; margin-bottom:6px;">Replace Image (Optional)</label><input type="file" accept="image/*" onchange="handleAllInfoImageUpload(event)" style="width:100%; color:#fff;"></div>
    `;

            document.getElementById('all-info-add-modal').style.display = 'flex';
        }

        function openAllInfoItemDetails(title, sub, description, imgUrl = '') {
            document.getElementById('all-info-detail-item-title').innerText = title;
            document.getElementById('all-info-detail-item-sub').innerText = sub;
            document.getElementById('all-info-detail-item-desc').innerText = description;
            const imgContainer = document.getElementById('all-info-detail-img-container');
            const imgElement = document.getElementById('all-info-detail-item-img');

            if (imgUrl) {
                imgElement.src = imgUrl;
                imgContainer.style.display = 'block';
            } else {
                imgContainer.style.display = 'none';
            }

            document.getElementById('all-info-item-detail-page').style.display = 'block';
        }

        function closeAllInfoItemDetails() {
            document.getElementById('all-info-item-detail-page').style.display = 'none';
        }

        function filterAllInfoItems() {
            const query = (document.getElementById('all-info-search-input')?.value || '').toLowerCase().trim();
            const activeSection = document.querySelector('#allInfoHubOverlay .view-section.active');
            if (!activeSection) return;
            activeSection.querySelectorAll('#businessAllItemsProductFeed .social-post-card, #businessAllItemsServiceFeed .social-post-card').forEach(card => {
                const frame = card.querySelector('.product-feed-rainbow-frame');
                const titleText = (frame?.querySelector('.product-feed-title')?.textContent || '').toLowerCase();
                const catText = (frame?.querySelector('.product-feed-category')?.textContent || '').toLowerCase();
                const descText = (frame?.dataset?.productDesc || '').toLowerCase();
                const haystack = `${titleText} ${catText} ${descText}`;
                card.style.display = (!query || haystack.includes(query)) ? 'flex' : 'none';
            });
            activeSection.querySelectorAll('.item-card').forEach(card => {
                const title = (card.getAttribute('data-title') || '').toLowerCase();
                card.style.display = (!query || title.includes(query)) ? 'flex' : 'none';
            });
        }

        function switchInfoHubMainTab(tabName, element) {
            // 1. Update the active styling on the top INFO / FEED buttons
            document.querySelectorAll('#allInfoHubOverlay .company-cat-btn').forEach(btn => {
                btn.classList.remove('active');
                btn.style.background = 'rgba(0, 240, 255, 0.05)';
                btn.style.borderColor = 'rgba(0, 240, 255, 0.3)';
                btn.style.color = 'rgba(255, 255, 255, 0.7)';
            });

            if (element) {
                element.classList.add('active');
                element.style.background = 'rgba(0, 240, 255, 0.2)';
                element.style.borderColor = '#00f0ff';
                element.style.color = '#fff';
            }

            const mainContainer = document.querySelector('#allInfoHubOverlay .main-container');
            const footerTabs = document.querySelector('#allInfoHubOverlay .app-footer');

            // Create or select the rich Feed container inside the Info Hub overlay
            let feedContainer = document.getElementById('infoHubFeedSection');
            if (!feedContainer) {
                feedContainer = document.createElement('div');
                feedContainer.id = 'infoHubFeedSection';
                feedContainer.style.display = 'none';
                feedContainer.innerHTML = `
            <!-- USER ACTIVITY SECTION -->
            <div class="profile-info-section" style="padding: 16px 0 0 0;">
                <div class="profile-info-top-row">
                    <label class="profile-feed-avatar-wrap" title="Upload profile image">
                        <img class="profile-feed-avatar-img" data-feed-avatar-img alt="Profile" />
                        <span class="profile-feed-avatar-badge"><i class="fa-solid fa-camera"></i></span>
                        <input type="file" accept="image/*" hidden onchange="window.handleProfileFeedAvatarUpload(this)" />
                    </label>
                    <div class="profile-info-text-col">
                        <h2 class="profile-name-title" style="font-family: 'Times New Roman', sans-serif; font-size: 1.1rem; font-weight: 800; color: #fff; display: flex; align-items: center; gap: 6px;">
                            NAME <i class="fa-solid fa-circle-check" style="color: #00f0ff; font-size: 0.85rem;"></i>
                        </h2>
                        <div class="profile-handle" style="font-size: 1rem; color: rgba(255, 255, 255, 0.6); margin-top: 2px;">∞username</div>
                        <div class="profile-about-tag" style="font-size: 1rem; color: #00f0ff; font-weight: 700; margin-top: 6px; text-transform: uppercase;">ABOUT:</div>
                    </div>
                </div>

                
                <div class="profile-stats-grid" style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 18px; padding-top: 14px; border-top: 1px solid rgba(255, 255, 255, 0.1); text-align: center;">
                    <div class="stat-item" style="display: flex; flex-direction: column;"><span class="stat-value" style="font-family: 'Orbitron', sans-serif; font-size: 1.1rem; font-weight: 800; color: #00f0ff;">0</span><span class="stat-label" style="font-size: 0.72rem; color: rgba(255, 255, 255, 0.6); text-transform: uppercase; margin-top: 2px;">Likes</span></div>
                    <div class="stat-item" style="display: flex; flex-direction: column;"><span class="stat-value" style="font-family: 'Orbitron', sans-serif; font-size: 1.1rem; font-weight: 800; color: #00f0ff;">0</span><span class="stat-label" style="font-size: 0.72rem; color: rgba(255, 255, 255, 0.6); text-transform: uppercase; margin-top: 2px;">Reposts</span></div>
                    <div class="stat-item" style="display: flex; flex-direction: column;"><span class="stat-value" style="font-family: 'Orbitron', sans-serif; font-size: 1.1rem; font-weight: 800; color: #00f0ff;">0</span><span class="stat-label" style="font-size: 0.72rem; color: rgba(255, 255, 255, 0.6); text-transform: uppercase; margin-top: 2px;">Comments</span></div>
                    <div class="stat-item" style="display: flex; flex-direction: column;"><span class="stat-value" style="font-family: 'Orbitron', sans-serif; font-size: 1.1rem; font-weight: 800; color: #00f0ff;">0</span><span class="stat-label" style="font-size: 0.72rem; color: rgba(255, 255, 255, 0.6); text-transform: uppercase; margin-top: 2px;">Shares</span></div>
                </div>
            </div>

            <!-- TABS HEADER -->
            <div class="profile-tabs-header" style="display: flex; align-items: center; justify-content: space-around; margin-top: 18px; padding: 0 4px;">
                <button class="profile-tab-btn active" style="background: transparent; border: 2px solid #ffffff; color: #fff; font-size: 1.25rem; padding: 8px 12px; cursor: pointer; flex: 1; display: flex; justify-content: center;"><i class="fa-solid fa-border-all"></i></button>
                <button class="profile-tab-btn" style="background: transparent; border: 2px solid transparent; border-bottom: 2px solid #fff; color: rgba(255,255,255,0.7); font-size: 1.25rem; padding: 8px 12px; cursor: pointer; flex: 1; display: flex; justify-content: center;"><i class="fa-solid fa-images"></i></button>
                <button class="profile-tab-btn" style="background: transparent; border: 2px solid transparent; border-bottom: 2px solid #fff; color: rgba(255,255,255,0.7); font-size: 1.25rem; padding: 8px 12px; cursor: pointer; flex: 1; display: flex; justify-content: center;"><i class="fa-solid fa-video"></i></button>
            </div>

            <!-- POST CARDS FEED STREAM -->
            <div class="social-feed" style="width: 100%; display: flex; flex-direction: column; gap: 20px; margin-top: 20px;">
                <div class="social-post-card" style="border-bottom: 1px solid rgba(255,255,255,0.15); padding: 16px 0; display: flex; flex-direction: column; gap: 12px;">
                    <div class="post-header" style="display: flex; align-items: center; gap: 10px;">
                        <div class="post-avatar" style="width: 40px; height: 40px; background: linear-gradient(135deg, #00f0ff, #ff007f); display: flex; align-items: center; justify-content: center; font-weight: bold; color: #fff;">USER</div>
                        <div class="post-author-info">
                            <h4 style="font-size: 1rem; color: #fff;">USER <i class="fa-solid fa-circle-check" style="color:#00f0ff;"></i></h4>
                            <span style="font-size: 0.75rem; color: rgba(255,255,255,0.6);">1 OCT 2026 • 10:00 AM</span>
                        </div>
                    </div>
                    <p class="post-text" style="font-size: 1rem; color: rgba(255,255,255,0.9); line-height: 1.4;">🚀 Welcome to my official personal profile feed! Here are all my custom updates and ecosystem launches.</p>
                </div>
            </div>
        `;
                mainContainer.appendChild(feedContainer);
            }

            if (tabName === 'feed') {
                document.querySelectorAll('#allInfoHubOverlay .view-section').forEach(sec => sec.style.display = 'none');
                if (footerTabs) footerTabs.style.display = 'none';
                feedContainer.style.display = 'block';
            } else {
                if (footerTabs) footerTabs.style.display = 'flex';
                feedContainer.style.display = 'none';
                const activeSubSection = document.getElementById(currentAllInfoTab);
                if (activeSubSection) {
                    activeSubSection.style.display = 'block';
                }
            }
        }

        function initFeedMediaUploaders(feedSelector) {
            try {
                const _fCheck = document.querySelector(feedSelector);
                if (_fCheck && _fCheck.id !== 'socialFeed' && _fCheck.querySelector('.social-post-card[data-db-synced="true"]')) {
                    if (typeof window.pruneDemoPostCardsIfPublished === 'function') window.pruneDemoPostCardsIfPublished(_fCheck);
                    return;
                }
            } catch (_) {}
            const mediaTypes = {
                image: {
                    accept: 'image/*',
                    prompt: 'Add an image to this post'
                },
                video: {
                    accept: 'video/*',
                    prompt: 'Add a video to this post'
                },
                audio: {
                    accept: 'audio/*',
                    prompt: 'Add an audio clip to this post'
                },
                file: {
                    accept: '',
                    prompt: 'Add a file to this post'
                }
            };

            const feed = document.querySelector(feedSelector);
            if (!feed) return;

            feed.querySelectorAll('.social-post-card').forEach(card => {
                const type = card.getAttribute('data-type');
                const config = mediaTypes[type];
                const container = card.querySelector('.post-media-container');

                if (!config || !container) return;

                if (type === 'file') {
                    container.innerHTML = `
            <div class="profile-feed-media-editor">
                <span>${config.prompt}</span>
                <label class="profile-feed-upload">
                    <span>Choose ${type}</span>
                    <input type="file" ${config.accept ? `accept="${config.accept}"` : ''}>
                </label>
                <div class="profile-feed-media-preview"></div>
            </div>
        `;

                    const input = container.querySelector('input[type="file"]');
                    const preview = container.querySelector('.profile-feed-media-preview');
                    input.addEventListener('change', (e) => {
                        const file = e.target.files[0];
                        if (!file) return;
                        preview.innerHTML = `
                    <div style="padding: 10px; background: rgba(0,240,255,0.1); border-radius: 6px; color: #fff;">
                        <i class="fa-solid fa-file-lines" style="color: #00f0ff; margin-right: 6px;"></i>
                        ${file.name} (${(file.size / 1024).toFixed(1)} KB)
                    </div>
                `;
                    });
                } else if (type === 'image') {
                    container.innerHTML = `
            <div class="profile-feed-media-editor">
                <span>${config.prompt}</span>
                <label class="profile-feed-upload">
                    <span>Choose image</span>
                    <input type="file" accept="image/*">
                </label>
                <div class="profile-feed-media-preview"></div>
            </div>
        `;
                    const input = container.querySelector('input[type="file"]');
                    const preview = container.querySelector('.profile-feed-media-preview');
                    input.addEventListener('change', async (e) => {
                        const file = e.target.files && e.target.files[0];
                        if (!file) return;
                        preview.innerHTML = '<div style="padding:10px;color:#00f0ff;font-size:0.85rem;">Uploading image...</div>';
                        const mediaUrl = await window.uploadImageToImgBB(file, 'works');
                        if (!mediaUrl) return;
                        preview.innerHTML = `<img src="${mediaUrl}" alt="Post image" style="width:100%; height:auto; border-radius:8px; margin-top:8px; display:block;">`;
                        const captionText = card.querySelector('.post-text')?.textContent?.trim() || '';
                        await savePostCardToDatabase(card, 'image', captionText, mediaUrl);
                    });
                } else if (type === 'video') {
                    container.innerHTML = `
            <div class="profile-feed-media-editor">
                <div class="profile-feed-media-header-row">
                    <span class="profile-feed-media-title"><i class="fa-solid fa-video"></i><span>Add a video <span class="profile-feed-media-accent">to this post</span></span></span>
                    <button type="button" class="profile-feed-get-pro-btn" onclick="handleGetProClick()"><i class="fa-solid fa-crown"></i> Get Pro</button>
                </div>
                <div class="profile-feed-video-options-row">
                    <label class="profile-feed-upload profile-feed-video-bar">
                        <span class="profile-feed-video-bar-left"><i class="fa-solid fa-video"></i><span>Add <span class="profile-feed-media-accent">30 sec</span> Video Directly</span></span>
                        <i class="fa-solid fa-chevron-right profile-feed-video-bar-chevron"></i>
                        <input type="file" accept="video/*">
                    </label>
                    <button type="button" class="profile-feed-upload profile-feed-video-bar profile-feed-video-url-toggle-btn">
                        <span class="profile-feed-video-bar-left"><i class="fa-solid fa-link"></i><span>Add URL</span></span>
                        <i class="fa-solid fa-chevron-right profile-feed-video-bar-chevron"></i>
                    </button>
                </div>
                <div class="profile-feed-url-row" style="display:none; gap:8px; width:100%; align-items:center; margin-top:6px;">
                    <input type="url" class="profile-feed-url-input" placeholder="Paste video URL (https://...)" style="flex:1; min-width:0; padding:8px 10px; background:#0b0f17; border:1px solid rgba(0,240,255,0.45); border-radius:6px; color:#fff; font-size:0.85rem; outline:none;">
                    <button type="button" class="profile-feed-upload profile-feed-apply-url-btn" style="flex-shrink:0; font-weight:700;">Add URL</button>
                </div>
                <div class="profile-feed-media-preview"></div>
            </div>
        `;
                    const directInput = container.querySelector('input[type="file"]');
                    const urlToggleBtn = container.querySelector('.profile-feed-video-url-toggle-btn');
                    const urlRow = container.querySelector('.profile-feed-url-row');
                    const urlInput = container.querySelector('.profile-feed-url-input');
                    const addBtn = container.querySelector('.profile-feed-apply-url-btn');
                    const preview = container.querySelector('.profile-feed-media-preview');
                    urlToggleBtn.addEventListener('click', () => {
                        urlRow.style.display = 'flex';
                        urlInput.focus();
                    });
                    directInput.addEventListener('change', async (e) => {
                        if (!window.requireInfinityAuthForPost()) return;
                        const file = e.target.files && e.target.files[0];
                        if (!file) return;
                        preview.innerHTML = '<div style="padding:10px;color:#00f0ff;font-size:0.85rem;">Checking video duration (max 30s)...</div>';
                        const check = await window.validateVideoDuration30Sec(file);
                        if (!check.valid) {
                            directInput.value = '';
                            preview.innerHTML = `<div style="padding:10px;color:#ff6b6b;font-size:0.85rem;">${escapeHtml(check.error)}</div>`;
                            alert(check.error);
                            return;
                        }
                        preview.innerHTML = '<div style="padding:10px;color:#00f0ff;font-size:0.85rem;">Uploading 30s video...</div>';
                        const fd = new FormData();
                        fd.append('file', file);
                        fd.append('folder', 'works');
                        const res = await fetch('/api/worker/upload', { method: 'POST', credentials: 'include', body: fd });
                        const json = await res.json().catch(() => ({}));
                        if (!res.ok || !json?.success || !json?.data?.url) {
                            const msg = json?.error?.message || (res.status === 401 ? 'Please sign in to upload videos.' : 'Video upload failed.');
                            directInput.value = '';
                            preview.innerHTML = `<div style="padding:10px;color:#ff6b6b;font-size:0.85rem;">${escapeHtml(msg)}</div>`;
                            alert(msg);
                            return;
                        }
                        const mediaUrl = json.data.url;
                        preview.innerHTML = `<video controls playsinline preload="metadata" src="${mediaUrl}" style="width:100%; height:auto; border-radius:8px; margin-top:8px; background:#000; display:block;"></video>`;
                        const captionText = card.querySelector('.post-text')?.textContent?.trim() || '';
                        await savePostCardToDatabase(card, 'video', captionText, mediaUrl);
                    });
                    const applyUrl = async () => {
                        const mediaUrl = urlInput.value.trim();
                        if (!mediaUrl) return;
                        preview.innerHTML = `<video controls playsinline preload="auto" referrerpolicy="no-referrer" onclick="if(event.target===this){this.paused?this.play():this.pause()}" onerror="window.handleInfinityMediaError(this, '${mediaUrl.replace(/'/g, "\'")}', 'video')" src="${normalizeExternalMediaUrl(mediaUrl)}" style="width:100%; height:auto; border-radius:8px; margin-top:8px; background:#000; display:block; cursor:pointer;"></video>`;
                        const captionText = card.querySelector('.post-text')?.textContent?.trim() || '';
                        await savePostCardToDatabase(card, 'video', captionText, mediaUrl);
                    };
                    addBtn.addEventListener('click', applyUrl);
                    urlInput.addEventListener('keydown', (e) => {
                        if (e.key === 'Enter') {
                            e.preventDefault();
                            applyUrl();
                        }
                    });
                } else {
                    const placeholder = `Paste ${type} URL (https://...)`;
                    container.innerHTML = `
            <div class="profile-feed-media-editor">
                <span>${config.prompt}</span>
                <button type="button" class="profile-feed-upload profile-feed-choose-url-btn">Choose ${type}</button>
                <div class="profile-feed-url-row" style="display:none; gap:8px; width:100%; align-items:center; margin-top:6px;">
                    <input type="url" class="profile-feed-url-input" placeholder="${placeholder}" style="flex:1; min-width:0; padding:8px 10px; background:#0b0f17; border:1px solid rgba(0,240,255,0.45); border-radius:6px; color:#fff; font-size:0.85rem; outline:none;">
                    <button type="button" class="profile-feed-upload profile-feed-apply-url-btn" style="flex-shrink:0; font-weight:700;">Add URL</button>
                </div>
                <div class="profile-feed-media-preview"></div>
            </div>
        `;
                    const chooseBtn = container.querySelector('.profile-feed-choose-url-btn');
                    const urlRow = container.querySelector('.profile-feed-url-row');
                    const urlInput = container.querySelector('.profile-feed-url-input');
                    const addBtn = container.querySelector('.profile-feed-apply-url-btn');
                    const preview = container.querySelector('.profile-feed-media-preview');
                    chooseBtn.addEventListener('click', () => {
                        chooseBtn.style.display = 'none';
                        urlRow.style.display = 'flex';
                        urlInput.focus();
                    });
                    const applyUrl = async () => {
                        const mediaUrl = urlInput.value.trim();
                        if (!mediaUrl) return;
                        if (type === 'image') {
                            const nUrl = normalizeExternalMediaUrl(mediaUrl);
                            preview.innerHTML = `<img src="${nUrl}" referrerpolicy="no-referrer" alt="Post image" onerror="window.handleInfinityImageError(this, '${mediaUrl.replace(/'/g, "\\'")}')" style="width:100%; height:auto; border-radius:8px; margin-top:8px; display:block;">`;
                        } else if (type === 'video') {
                            preview.innerHTML = `<video controls playsinline preload="metadata" referrerpolicy="no-referrer" onclick="if(event.target===this){this.paused?this.play():this.pause()}" onerror="window.handleInfinityMediaError(this, \'${mediaUrl.replace(/\'/g, "\\\'")}\', \'video\')" src="${normalizeExternalMediaUrl(mediaUrl)}" style="width:100%; height:auto; border-radius:8px; margin-top:8px; background:#000; display:block; cursor:pointer;"></video>`;
                        } else if (type === 'audio') {
                            preview.innerHTML = `<audio controls src="${mediaUrl}" style="width:100%; margin-top:8px;"></audio>`;
                        }
                        const captionText = card.querySelector('.post-text')?.textContent?.trim() || '';
                        await savePostCardToDatabase(card, type, captionText, mediaUrl);
                    };
                    addBtn.addEventListener('click', applyUrl);
                    urlInput.addEventListener('keydown', (e) => {
                        if (e.key === 'Enter') {
                            e.preventDefault();
                            applyUrl();
                        }
                    });
                }
            });
        }

        // Initialize after the legacy markup has been mounted. In Next.js this
        // script is injected after hydration, so DOMContentLoaded may have fired.
        function initializeInfinityFeedMediaUploaders() {
            initFeedMediaUploaders('#userFeed');
            initFeedMediaUploaders('#socialFeed');
            const msgFeed = document.getElementById('messageFloaterFeed');
            if (msgFeed && !msgFeed.dataset.uploadersInitialized) {
                initFeedMediaUploaders('#messageFloaterFeed');
                msgFeed.dataset.uploadersInitialized = 'true';
            }
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initializeInfinityFeedMediaUploaders, { once: true });
        } else {
            initializeInfinityFeedMediaUploaders();
        }

        function revealCompanyMediaUrlInput(btn) {
            const editor = btn.closest('.profile-feed-media-editor');
            if (!editor) return;
            btn.style.display = 'none';
            const row = editor.querySelector('.profile-feed-url-row');
            if (row) {
                row.style.display = 'flex';
                row.querySelector('.profile-feed-url-input')?.focus();
            }
        }

        function revealCompanyVideoOptions(btn) {
            const editor = btn.closest('.profile-feed-media-editor');
            if (!editor) return;
            btn.style.display = 'none';
            const optionsRow = editor.querySelector('.profile-feed-video-options-row');
            if (optionsRow) optionsRow.style.display = 'flex';
        }

        function revealCompanyVideoUrlInput(btn) {
            const editor = btn.closest('.profile-feed-media-editor');
            if (!editor) return;
            const row = editor.querySelector('.profile-feed-url-row');
            if (row) {
                row.style.display = 'flex';
                row.querySelector('.profile-feed-url-input')?.focus();
            }
        }

        async function handleCompanyVideoUpload(input) {
            if (!window.requireInfinityAuthForPost()) return;
            const file = input?.files && input.files[0];
            if (!file) return;
            const card = input.closest('.social-post-card');
            const previewContainer = card?.querySelector('.profile-feed-media-preview');
            const editorBox = card?.querySelector('.profile-feed-media-editor');
            if (!previewContainer) return;

            previewContainer.innerHTML = '<div style="padding:12px;color:#00f0ff;font-size:0.85rem;">Checking video duration (max 30s)...</div>';
            const check = await window.validateVideoDuration30Sec(file);
            if (!check.valid) {
                input.value = '';
                previewContainer.innerHTML = `<div style="padding:12px;color:#ff6b6b;font-size:0.85rem;">${escapeHtml(check.error)}</div>`;
                alert(check.error);
                return;
            }

            if (editorBox) editorBox.style.display = 'none';
            previewContainer.innerHTML = '<div style="padding:12px;color:#00f0ff;font-size:0.85rem;">Uploading 30s video...</div>';

            const fd = new FormData();
            fd.append('file', file);
            fd.append('folder', 'works');
            const res = await fetch('/api/worker/upload', { method: 'POST', credentials: 'include', body: fd });
            const json = await res.json().catch(() => ({}));
            if (!res.ok || !json?.success || !json?.data?.url) {
                const msg = json?.error?.message || (res.status === 401 ? 'Please sign in to upload videos.' : 'Video upload failed.');
                input.value = '';
                if (editorBox) editorBox.style.display = 'flex';
                previewContainer.innerHTML = `<div style="padding:12px;color:#ff6b6b;font-size:0.85rem;">${escapeHtml(msg)}</div>`;
                alert(msg);
                return;
            }

            const mediaUrl = json.data.url;
            previewContainer.innerHTML = `<video src="${mediaUrl}" controls playsinline style="width: 100%; height: auto; display: block; border: 1px solid rgba(255,255,255,0.1); background:#000;"></video>`;
            const captionText = card?.querySelector('.post-text')?.textContent?.trim() || '';
            void savePostCardToDatabase(card, 'video', captionText, mediaUrl);
        }

        async function handleCompanyImageUpload(input) {
            if (!window.requireInfinityAuthForPost()) return;
            const file = input?.files && input.files[0];
            if (!file) return;
            const card = input.closest('.social-post-card');
            const previewContainer = card?.querySelector('.profile-feed-media-preview');
            const editorBox = card?.querySelector('.profile-feed-media-editor');
            if (!previewContainer) return;

            if (editorBox) editorBox.style.display = 'none';
            previewContainer.innerHTML = '<div style="padding:12px;color:#00f0ff;font-size:0.85rem;">Uploading image...</div>';

            const mediaUrl = await window.uploadImageToImgBB(file, 'works');
            if (!mediaUrl) return;
            previewContainer.innerHTML = `<img src="${mediaUrl}" alt="${escapeHtml(file.name || 'Post image')}" style="width: 100%; height: auto; display: block; border: 1px solid rgba(255,255,255,0.1);">`;
            const captionText = card?.querySelector('.post-text')?.textContent?.trim() || '';
            void savePostCardToDatabase(card, 'image', captionText, mediaUrl);
        }

        function handleCompanyMediaUrl(triggerBtn, type) {
            if (!window.requireInfinityAuthForPost()) return;
            const card = triggerBtn.closest('.social-post-card');
            const previewContainer = card.querySelector('.profile-feed-media-preview');
            const editorBox = card.querySelector('.profile-feed-media-editor');
            const urlInput = editorBox ? editorBox.querySelector('.profile-feed-url-input') : null;
            const mediaUrl = urlInput ? urlInput.value.trim() : '';
            if (!mediaUrl || !previewContainer) return;

            if (editorBox) editorBox.style.display = 'none';
            previewContainer.innerHTML = '';

            if (type === 'image') {
                previewContainer.innerHTML = `<img src="${mediaUrl}" alt="Post image" style="width: 100%; height: auto; display: block; border: 1px solid rgba(255,255,255,0.1);">`;
            } else if (type === 'video') {
                previewContainer.innerHTML = `<video src="${mediaUrl}" controls playsinline style="width: 100%; height: auto; display: block; border: 1px solid rgba(255,255,255,0.1);"></video>`;
            } else if (type === 'audio') {
                previewContainer.innerHTML = `<audio src="${mediaUrl}" controls style="width: 100%; margin-top: 5px;"></audio>`;
            }
            const captionText = card?.querySelector('.post-text')?.textContent?.trim() || '';
            void savePostCardToDatabase(card, type, captionText, mediaUrl);
        }

        function handleCompanyMediaUpload(input, type) {
            if (!window.requireInfinityAuthForPost()) return;
            const card = input.closest('.social-post-card');
            const previewContainer = card.querySelector('.profile-feed-media-preview');
            const editorBox = card.querySelector('.profile-feed-media-editor');

            if (!input.files || !input.files[0]) return;
            const file = input.files[0];
            const fileUrl = URL.createObjectURL(file);

            editorBox.style.display = 'none';
            previewContainer.innerHTML = '';

            if (type === 'image') {
                previewContainer.innerHTML = `<img src="${fileUrl}" alt="${file.name}" style="width: 100%; height: auto; display: block; border: 1px solid rgba(255,255,255,0.1);">`;
            } else if (type === 'video') {
                previewContainer.innerHTML = `<video src="${fileUrl}" controls playsinline style="width: 100%; height: auto; display: block; border: 1px solid rgba(255,255,255,0.1);"></video>`;
            } else if (type === 'audio') {
                previewContainer.innerHTML = `<audio src="${fileUrl}" controls style="width: 100%; margin-top: 5px;"></audio>`;
            } else if (type === 'file') {
                const sizeKB = (file.size / 1024).toFixed(1);
                previewContainer.innerHTML = `
            <div style="background: rgba(0, 240, 255, 0.05); border: 1px solid rgba(0, 240, 255, 0.2); border-radius: 8px; padding: 14px; display: flex; align-items: center; justify-content: space-between;">
                <div style="display: flex; align-items: center; gap: 12px;">
                    <i class="fa-solid fa-file-lines" style="font-size: 2.2rem; color: #ff007f;"></i>
                    <div>
                        <div style="font-weight: 700; font-size: 0.95rem; color: #fff;">${file.name}</div>
                        <div style="font-size: 0.75rem; color: rgba(255, 255, 255, 0.6);">${sizeKB} KB</div>
                    </div>
                </div>
                <a href="${fileUrl}" download="${file.name}" style="background: rgba(0, 240, 255, 0.1); padding: 8px 14px; border-radius: 8px; border: 1px solid rgba(0, 240, 255, 0.3); color: #00f0ff; text-decoration: none; font-size: 1rem;">
                    <i class="fa-solid fa-download"></i>
                </a>
            </div>`;
            }
        }

/* === INFINITY AUTH PROFILE HEADER SYNC === */
(function initInfinityAuthProfile() {
    let activeAuthUser = null;

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatHandle(username) {
        if (!username) return '∞user';
        const cleaned = String(username).trim().replace(/^(?:♾️|♾|∞|@)+/u, '');
        return cleaned ? '∞' + cleaned : '∞user';
    }

    function getInitial(profile, user) {
        const source = (profile && profile.display_name)
            || (profile && String(profile.username || '').replace(/^(?:♾️|♾|∞|@)+/u, ''))
            || (user && user.email)
            || 'I';
        return String(source).trim().charAt(0).toUpperCase() || 'I';
    }

    function applyLoggedOutState() {
        activeAuthUser = null;
        try { localStorage.removeItem('myNetworks'); } catch {}
        if (typeof window.resetBuildNetworkSessionState === 'function') {
            window.resetBuildNetworkSessionState();
        }
        document.querySelectorAll('.header-profile-trigger').forEach(trigger => {
            trigger.removeAttribute('data-authenticated');
            trigger.removeAttribute('title');
            trigger.innerHTML = '<i class="fa-solid fa-user matrix-icon"></i>';
        });

        const overlay = document.getElementById('userMenuOverlay');
        if (overlay && overlay.dataset.authMode === 'logged-in') {
            delete overlay.dataset.authMode;
            overlay.innerHTML = `
                <div style="display: flex; justify-content: flex-end; padding: 10px;">
                    <button onclick="closeUserMenuOverlay()" style="background: transparent; border: none; color: #fff; font-size: 1.5rem; cursor: pointer;"><i class="fa-solid fa-xmark"></i></button>
                </div>
                <div class="glow-container btn-container" style="flex: 1; min-height: 80px;" onclick="selectUserMenuOption('User Login')">
                    <button class="menu-btn">LOGIN AS A USER</button>
                </div>
                <div class="glow-container btn-container" style="flex: 1; min-height: 80px;" onclick="selectUserMenuOption('Student Account')">
                    <button class="menu-btn">STUDENT ACCOUNT</button>
                </div>
                <div class="glow-container btn-container" style="flex: 1; min-height: 80px;" onclick="selectUserMenuOption('Register Work')">
                    <button class="menu-btn">REGISTER YOUR WORK</button>
                </div>
                <div class="glow-container btn-container" style="flex: 1; min-height: 80px;" onclick="selectUserMenuOption('Register Business')">
                    <button class="menu-btn">REGISTER YOUR BUSINESS</button>
                </div>
                <div class="glow-container btn-container" style="flex: 1; min-height: 80px;" onclick="selectUserMenuOption('Government Portal')">
                    <button class="menu-btn" style="font-family: Georgia, 'Times New Roman', serif; font-weight: 800; letter-spacing: 0.6px;">GOVERNMENT PORTAL</button>
                </div>
                <button type="button" onclick="window.location.assign('/company-seeds')" aria-label="Company Seeds" title="Company Seeds" style="position: fixed; left: 10px; bottom: 10px; width: 32px; height: 32px; border-radius: 50%; background: #ffe600; color: #05070f; border: none; font-family: Arial, sans-serif; font-size: 19px; font-weight: 900; line-height: 1; display: flex; align-items: center; justify-content: center; cursor: pointer; z-index: 6010; box-shadow: 0 2px 10px rgba(255, 230, 0, 0.35);">i</button>
            `;
        }
    }

    function getAccountSessions() {
        try {
            return JSON.parse(localStorage.getItem('infinityAccountSessions') || '{}') || {};
        } catch {
            return {};
        }
    }

    function saveAccountSessions(sessions) {
        try {
            localStorage.setItem('infinityAccountSessions', JSON.stringify(sessions));
        } catch {}
    }

    function getAccountStack() {
        try {
            const arr = JSON.parse(localStorage.getItem('infinityAccountStack') || '[]');
            return Array.isArray(arr) ? arr : [];
        } catch {
            return [];
        }
    }

    function saveAccountStack(stack) {
        try {
            localStorage.setItem('infinityAccountStack', JSON.stringify(stack));
        } catch {}
    }

    function recordAccountSession(authData) {
        const type = authData?.profile?.account_type || 'personal';
        const sessions = getAccountSessions();
        sessions[type] = authData;
        saveAccountSessions(sessions);

        const stack = getAccountStack().filter(t => t !== type);
        stack.push(type);
        saveAccountStack(stack);
        try {
            localStorage.setItem('infinityActiveAccountType', type);
        } catch {}
    }

    function applyLoggedInState(data) {
        if (!data || !data.profile) return;
        const prevId = activeAuthUser?.profile?.id || null;
        const prevType = activeAuthUser?.profile?.account_type || null;
        activeAuthUser = data;
        if (prevId !== data.profile.id || prevType !== data.profile.account_type) {
            if (typeof window.onAccountSwitchedForNetwork === 'function') {
                window.onAccountSwitchedForNetwork();
            }
            if (typeof window.syncTargetSupportsFromDatabase === 'function') {
                window.syncTargetSupportsFromDatabase();
            }
        }
        recordAccountSession(data);

        const profile = data.profile;
        const user = data.user || {};
        const displayName = profile.display_name || formatHandle(profile.username);
        const handle = formatHandle(profile.username);
        const initial = getInitial(profile, user);
        const accountLabel = profile.account_type === 'creator'
            ? 'Work'
            : profile.account_type === 'business'
                ? 'Business'
                : profile.account_type === 'student'
                    ? 'Student'
                    : profile.account_type === 'government'
                        ? 'Government'
                        : 'User';

        // Replace the generic cyan user silhouette icon with the logged-in user's profile badge/avatar
        document.querySelectorAll('.header-profile-trigger').forEach(trigger => {
            trigger.setAttribute('data-authenticated', 'true');
            trigger.setAttribute('title', `${displayName} (${handle})`);
            if (profile.avatar_url) {
                trigger.innerHTML = `<img src="${escapeHtml(profile.avatar_url)}" alt="${escapeHtml(displayName)}" style="width: 100%; height: 100%; object-fit: cover; border-radius: inherit; display: block;" />`;
            } else {
                trigger.innerHTML = `<span style="width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 0.95rem; letter-spacing: 0.02em; color: #05070f; background: linear-gradient(135deg, #39e8f4, #7c5cff); border-radius: inherit;">${escapeHtml(initial)}</span>`;
            }
        });

        // Update #userFeedSection header if present
        const userFeed = document.getElementById('userFeedSection');
        if (userFeed) {
            const isBusinessAccount = profile.account_type === 'business';
            if (!isBusinessAccount) {
                const nameTitle = userFeed.querySelector('.profile-name-title');
                if (nameTitle && nameTitle.firstChild) {
                    nameTitle.firstChild.nodeValue = displayName + ' ';
                }
            }
            const handleEl = userFeed.querySelector('.profile-handle');
            if (handleEl) {
                handleEl.textContent = handle;
            }
            const infoUsernameEl = document.getElementById('display-prof-username');
            if (infoUsernameEl) {
                infoUsernameEl.textContent = handle;
            }
            if (isBusinessAccount && typeof window.syncBusinessFeedHeader === 'function') {
                window.syncBusinessFeedHeader();
            }
            if (typeof window.applyProfileContactToDom === 'function') {
                window.applyProfileContactToDom(profile, ['userFeedSection']);
            }
            const feedAvatarImg = userFeed.querySelector('[data-feed-avatar-img]');
            if (feedAvatarImg) {
                if (profile.avatar_url) {
                    feedAvatarImg.src = profile.avatar_url;
                    feedAvatarImg.style.display = 'block';
                } else {
                    feedAvatarImg.removeAttribute('src');
                    feedAvatarImg.style.display = 'none';
                }
            }
        }
        if (typeof window.populatePostAuthorSelector === 'function') {
            window.populatePostAuthorSelector();
        }

        // Update #userMenuOverlay to show logged-in profile actions instead of login/register buttons
        const overlay = document.getElementById('userMenuOverlay');
        if (overlay) {
            overlay.dataset.authMode = 'logged-in';
            overlay.innerHTML = `
                <div style="display: flex; justify-content: flex-end; padding: 10px;">
                    <button onclick="closeUserMenuOverlay()" style="background: transparent; border: none; color: #fff; font-size: 1.5rem; cursor: pointer;"><i class="fa-solid fa-xmark"></i></button>
                </div>
                <div style="max-width: 460px; width: 100%; margin: 12px auto; padding: 24px; border-radius: 16px; background: rgba(12, 18, 34, 0.95); border: 1px solid rgba(57, 232, 244, 0.35); color: #fff; display: flex; flex-direction: column; gap: 16px;">
                    <div style="display: flex; align-items: center; gap: 14px;">
                        ${
                            profile.avatar_url
                                ? `<img src="${escapeHtml(profile.avatar_url)}" alt="${escapeHtml(displayName)}" style="width: 56px; height: 56px; border-radius: 14px; object-fit: cover; border: 2px solid #39e8f4;" />`
                                : `<div style="width: 56px; height: 56px; border-radius: 14px; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 1.4rem; color: #05070f; background: linear-gradient(135deg, #39e8f4, #7c5cff);">${escapeHtml(initial)}</div>`
                        }
                        <div style="min-width: 0;">
                            <div style="font-size: 1.15rem; font-weight: 700; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(displayName)}</div>
                            <div style="font-size: 0.92rem; color: #39e8f4; font-weight: 600;">${escapeHtml(handle)}</div>
                            <div style="font-size: 0.8rem; color: #94a3b8; margin-top: 2px;">${escapeHtml(accountLabel)} Account${user.email ? ' · ' + escapeHtml(user.email) : ''}</div>
                        </div>
                    </div>
                    <button type="button" onclick="openMyProfileFromMenu()" style="width: 100%; padding: 13px 16px; border-radius: 10px; border: 1px solid rgba(57, 232, 244, 0.5); background: rgba(57, 232, 244, 0.12); color: #39e8f4; font-weight: 700; font-size: 0.95rem; cursor: pointer;">
                        View My Profile
                    </button>
                    <button type="button" onclick="logoutInfinityUser()" style="width: 100%; padding: 13px 16px; border-radius: 10px; border: 1px solid rgba(244, 63, 94, 0.45); background: rgba(244, 63, 94, 0.12); color: #fda4af; font-weight: 700; font-size: 0.95rem; cursor: pointer;">
                        Sign Out
                    </button>
                </div>
            `;
        }
    }

    function detectAccountTypeForElement(el, forcedType) {
        if (forcedType) return forcedType;
        if (el.closest('#visitorFeedPage')) return 'personal';
        if (el.closest('#userProfilePage')) return 'business';
        return activeAuthUser?.profile?.account_type || 'personal';
    }

    function openTargetAccountPage(targetType) {
        const wp = document.getElementById('workerProfileOverlay');
        const vf = document.getElementById('visitorFeedPage');
        const up = document.getElementById('userProfilePage');
        const sm = document.getElementById('socialMediaPage');
        const mm = document.getElementById('marketMatrixPage');

        const spEl = document.getElementById('studentProfilePage');
        if (targetType !== 'creator' && wp) wp.style.display = 'none';
        if (targetType !== 'personal' && vf) vf.style.display = 'none';
        if (targetType !== 'business' && up) up.style.display = 'none';
        if (targetType !== 'student' && spEl) spEl.style.display = 'none';
        if (mm) mm.style.display = 'none';

        if (targetType === 'creator') {
            if (typeof openWorkerProfilePage === 'function') openWorkerProfilePage();
        } else if (targetType === 'student') {
            if (typeof window.openStudentProfilePage === 'function') {
                window.openStudentProfilePage();
            } else {
                setTimeout(() => {
                    if (typeof window.openStudentProfilePage === 'function') window.openStudentProfilePage();
                }, 0);
            }
        } else if (targetType === 'business') {
            if (sm) sm.style.display = 'flex';
            if (typeof toggleUserPage === 'function') {
                activeView = 'home';
                toggleUserPage();
                if (typeof window.syncBusinessFeedHeader === 'function') {
                    window.syncBusinessFeedHeader();
                }
            } else if (up) {
                up.style.display = 'block';
            }
        } else {
            if (typeof openVisitorFeedPage === 'function') openVisitorFeedPage();
        }
    }

    window.closeAccountSwitcherRow = function (btnEl) {
        const grid = btnEl?.closest('.profile-stats-grid');
        if (!grid || !grid.dataset.originalStatsHtml) return;
        grid.innerHTML = grid.dataset.originalStatsHtml;
        delete grid.dataset.originalStatsHtml;
    };

    window.handleAccountSwitchOrSignIn = function (targetType, btnEl) {
        if (btnEl) window.closeAccountSwitcherRow(btnEl);
        if (typeof window.closeFloatingUserProfileHeader === 'function') window.closeFloatingUserProfileHeader();
        const sessions = getAccountSessions();
        if (sessions[targetType] && sessions[targetType].profile) {
            try {
                localStorage.setItem('userData', JSON.stringify(sessions[targetType]));
                localStorage.setItem('infinityActiveAccountType', targetType);
                localStorage.setItem('infinityActivePageView', targetType);
            } catch {}
            applyLoggedInState(sessions[targetType]);
            openTargetAccountPage(targetType);
            return;
        }
        window.location.href = `/login?type=${encodeURIComponent(targetType)}&register=true`;
    };

    window.handleAccountSignOutFromRow = async function (currentType, btnEl) {
        if (btnEl) window.closeAccountSwitcherRow(btnEl);
        if (typeof window.closeFloatingUserProfileHeader === 'function') window.closeFloatingUserProfileHeader();
        const sessions = getAccountSessions();
        delete sessions[currentType];
        saveAccountSessions(sessions);

        const stack = getAccountStack().filter(t => t !== currentType);
        saveAccountStack(stack);

        const prevType = stack[stack.length - 1];
        if (prevType && sessions[prevType] && sessions[prevType].profile) {
            try {
                localStorage.setItem('userData', JSON.stringify(sessions[prevType]));
                localStorage.setItem('infinityActiveAccountType', prevType);
                localStorage.setItem('infinityActivePageView', prevType);
            } catch {}
            applyLoggedInState(sessions[prevType]);
            openTargetAccountPage(prevType);
            return;
        }

        try {
            await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
        } catch {}
        try {
            localStorage.removeItem('userData');
            localStorage.removeItem('infinityAccountSessions');
            localStorage.removeItem('infinityAccountStack');
            localStorage.removeItem('infinityActiveAccountType');
            localStorage.removeItem('infinityActivePageView');
            localStorage.removeItem('myNetworks');
        } catch {}
        applyLoggedOutState();
        window.location.href = `/login?type=${encodeURIComponent(currentType || 'personal')}&register=true`;
    };

    window.applyLoggedInState = applyLoggedInState;
    window.applyLoggedOutState = applyLoggedOutState;

    window.openAccountSwitcherRow = function (triggerEl, forcedType) {
        const host = triggerEl?.closest('.profile-info-section, #spInfoMainPage, #workerInfoView, #workerFeedView') || triggerEl?.parentElement;
        if (!host) return;
        const doc = host.ownerDocument || document;
        const statsGrid = host.querySelector('.profile-stats-grid');

        // Toggle closed if already open
        const existingRow = host.querySelector('.account-switcher-dropdown-row');
        if (existingRow) {
            existingRow.remove();
            triggerEl?.classList.remove('active');
            return;
        }

        const currentType = detectAccountTypeForElement(statsGrid || host, forcedType);
        const allOptions = [
            { type: 'personal', label: 'User', icon: 'fa-solid fa-user' },
            { type: 'student', label: 'Student', icon: 'fa-solid fa-graduation-cap' },
            { type: 'creator', label: 'Work', icon: 'fa-solid fa-briefcase' },
            { type: 'business', label: 'Business', icon: 'fa-solid fa-building' },
            { type: 'government', label: 'Govt', icon: 'fa-solid fa-landmark' }
        ];
        const otherOptions = allOptions.filter(o => o.type !== currentType);

        const parentPrefix = doc !== document ? 'window.parent.' : '';
        const btnStyle = 'background:rgba(0,240,255,0.06); border:1px solid rgba(0,240,255,0.35); border-radius:10px; padding:10px 4px; color:#fff; cursor:pointer; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:5px; font-size:0.72rem; font-weight:700; text-transform:uppercase; letter-spacing:0.3px;';
        const signOutStyle = 'background:rgba(244,63,94,0.12); border:1px solid rgba(244,63,94,0.45); border-radius:10px; padding:10px 4px; color:#fda4af; cursor:pointer; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:5px; font-size:0.72rem; font-weight:700; text-transform:uppercase; letter-spacing:0.3px;';

        const row = doc.createElement('div');
        row.className = 'account-switcher-dropdown-row';
        row.style.cssText = `display:grid; grid-template-columns:repeat(${otherOptions.length + 1}, minmax(0, 1fr)); gap:6px; margin-top:12px; width:100%; box-sizing:border-box;`;
        row.innerHTML = `
            <button type="button" onclick="${parentPrefix}handleAccountSignOutFromRow('${currentType}', this)" style="${signOutStyle}" title="Sign Out">
                <i class="fa-solid fa-right-from-bracket" style="font-size:1.05rem;"></i>
                <span>Sign Out</span>
            </button>
            ${otherOptions.map(opt => `
            <button type="button" onclick="${parentPrefix}handleAccountSwitchOrSignIn('${opt.type}', this)" style="${btnStyle}" title="Sign in as ${opt.label}">
                <i class="${opt.icon}" style="font-size:1.05rem; color:#00f0ff;"></i>
                <span>${opt.label}</span>
            </button>`).join('')}
        `;

        if (statsGrid && statsGrid.parentElement) {
            statsGrid.parentElement.insertBefore(row, statsGrid);
        } else {
            host.appendChild(row);
        }
        triggerEl?.classList.add('active');
    };


    window.getSignedInOwnProfile = function () {
        let cached = {};
        try { cached = JSON.parse(localStorage.getItem('userData') || '{}') || {}; } catch {}
        const prof = (typeof activeAuthUser !== 'undefined' && activeAuthUser && activeAuthUser.profile) || cached.profile || window.currentAuthProfile || {};
        const activeId = (typeof getActiveAccountIdentity === 'function' && getActiveAccountIdentity()?.id) || (typeof getCurrentViewerUserId === 'function' && getCurrentViewerUserId()) || '';
        const id = String(prof.id || cached.user?.id || activeId || '').trim();
        const rawUn = String(prof.username || cached.profile?.username || cached.user?.username || '').replace(/^(?:♾️|♾|∞|@)+/gu, '').trim();
        const account_type = String(prof.account_type || localStorage.getItem('infinityActiveAccountType') || 'personal').toLowerCase().trim();
        return { id, username: rawUn, account_type };
    };

    window.openMyProfileFromMenu = function () {
        const sr = document.getElementById('homeHeaderUserResults');
        if (sr) { sr.style.display = 'none'; sr.innerHTML = ''; }
        if (typeof closeUserMenuOverlay === 'function') closeUserMenuOverlay();
        const own = window.getSignedInOwnProfile();
        const accountType = own.account_type || 'personal';
        if (own.username && typeof window.setInfinityProfileUrl === 'function') {
            window.setInfinityProfileUrl(own.username);
        }

        if (accountType === 'creator') {
            if (typeof openWorkerProfilePage === 'function') {
                openWorkerProfilePage();
            }
            return;
        }

        if (accountType === 'student') {
            if (typeof window.openStudentProfilePage === 'function') {
                window.openStudentProfilePage();
            }
            return;
        }

        if (accountType === 'business') {
            if (typeof toggleUserPage === 'function') {
                if (typeof activeView !== 'undefined' && activeView === 'user') {
                    activeView = 'home';
                }
                toggleUserPage();
            }
            return;
        }

        if (typeof openVisitorFeedPage === 'function') {
            openVisitorFeedPage();
        }
    };

    window.logoutInfinityUser = async function () {
        try {
            await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
        } catch (err) {
            console.warn('Logout request failed:', err);
        }
        try {
            localStorage.removeItem('userData');
            localStorage.removeItem('infinityAccountSessions');
            localStorage.removeItem('infinityAccountStack');
            localStorage.removeItem('infinityActiveAccountType');
            localStorage.removeItem('infinityActivePageView');
            localStorage.removeItem('myNetworks');
        } catch {}
        applyLoggedOutState();
        if (typeof closeUserMenuOverlay === 'function') closeUserMenuOverlay();
        window.location.reload();
    };

    async function syncAuthProfile() {
        let cachedUser = null;
        try {
            const activeType = localStorage.getItem('infinityActiveAccountType');
            const sessions = getAccountSessions();
            if (activeType && sessions[activeType] && sessions[activeType].profile) {
                cachedUser = sessions[activeType];
                localStorage.setItem('userData', JSON.stringify(cachedUser));
            } else {
                const cached = localStorage.getItem('userData');
                if (cached) {
                    const parsed = JSON.parse(cached);
                    if (parsed && parsed.profile) cachedUser = parsed;
                }
            }
            if (cachedUser && cachedUser.profile) {
                applyLoggedInState(cachedUser);
            }
        } catch {}

        let isFreshLogin = false;
        let freshLoginType = '';
        let openedFreshProfile = false;
        try {
            const params = new URLSearchParams(window.location.search);
            isFreshLogin = params.get('openProfile') === '1';
            const rawType = params.get('accountType') || '';
            if (['personal', 'student', 'creator', 'business', 'government'].includes(rawType)) {
                freshLoginType = rawType;
            }
        } catch {}

        const openFreshProfilePage = (type) => {
            const targetType = ['personal', 'student', 'creator', 'business', 'government'].includes(type)
                ? type
                : (freshLoginType || 'personal');
            try { localStorage.setItem('infinityActivePageView', targetType); } catch {}
            if (typeof openTargetAccountPage === 'function') {
                openTargetAccountPage(targetType);
            } else if (typeof window.openMyProfileFromMenu === 'function') {
                window.openMyProfileFromMenu();
            }
            openedFreshProfile = true;
        };

        const isAccountView = (v) =>
            v === 'personal' || v === 'student' || v === 'creator' || v === 'business' || v === 'government';

        const restoreSavedAccountPage = () => {
            try {
                const savedView = localStorage.getItem('infinityActivePageView') || '';
                if (isAccountView(savedView)) {
                    openTargetAccountPage(savedView);
                    return true;
                }
            } catch {}
            return false;
        };

        // Always land on the Home feed on reload/refresh; only auto-open a profile page
        // immediately after a fresh login (?openProfile=1).
        if (cachedUser && cachedUser.profile) {
            const cachedType = cachedUser.profile.account_type || freshLoginType || 'personal';
            if (isFreshLogin) {
                openFreshProfilePage(freshLoginType || cachedType);
            } else {
                try { localStorage.setItem('infinityActivePageView', 'home'); } catch {}
            }
        }

        try {
            const res = await fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' });
            if (res.ok) {
                const json = await res.json();
                if (json && json.success && json.data && json.data.profile) {
                    const serverType = json.data.profile.account_type || 'personal';

                    // Preserve an explicitly shifted account session across refresh/reload
                    // (e.g. switched Business -> Work), while still landing on the Home feed.
                    const _savedActiveType = (() => {
                        try { return localStorage.getItem('infinityActiveAccountType') || ''; } catch { return ''; }
                    })();
                    const _savedSessions = (typeof getAccountSessions === 'function') ? getAccountSessions() : {};
                    const _shiftedSession = (!isFreshLogin && _savedActiveType && _savedSessions[_savedActiveType] && _savedSessions[_savedActiveType].profile)
                        ? _savedSessions[_savedActiveType]
                        : null;

                    if (_shiftedSession && _savedActiveType !== serverType) {
                        try {
                            localStorage.setItem('userData', JSON.stringify(_shiftedSession));
                            localStorage.setItem('infinityActiveAccountType', _savedActiveType);
                        } catch {}
                        applyLoggedInState(_shiftedSession);
                    } else {
                        try {
                            localStorage.setItem('userData', JSON.stringify(json.data));
                            localStorage.setItem('infinityActiveAccountType', serverType);
                        } catch {}
                        applyLoggedInState(json.data);
                    }

                    if (isFreshLogin) {
                        try {
                            const params = new URLSearchParams(window.location.search);
                            params.delete('openProfile');
                            params.delete('accountType');
                            const cleanQuery = params.toString();
                            const cleanUrl = window.location.pathname + (cleanQuery ? '?' + cleanQuery : '') + window.location.hash;
                            window.history.replaceState(window.history.state || {}, '', cleanUrl);
                        } catch {}
                        if (!openedFreshProfile || serverType !== (freshLoginType || serverType)) {
                            openFreshProfilePage(serverType);
                        } else {
                            try { localStorage.setItem('infinityActivePageView', serverType); } catch {}
                        }
                    } else {
                        // On reload/refresh, stay signed in silently and keep landing page as Home feed.
                        try { localStorage.setItem('infinityActivePageView', 'home'); } catch {}
                    }
                    return;
                }
            }
            if (res.status === 401) {
                try {
                    localStorage.removeItem('userData');
                    localStorage.removeItem('infinityActiveAccountType');
                    localStorage.removeItem('infinityActivePageView');
                } catch {}
                applyLoggedOutState();
            }
        } catch (err) {
            console.warn('Could not sync auth profile:', err);
            if (isFreshLogin && !openedFreshProfile) {
                openFreshProfilePage(freshLoginType || (cachedUser && cachedUser.profile && cachedUser.profile.account_type) || 'personal');
            } else if (!isFreshLogin && !openedFreshProfile) {
                try { localStorage.setItem('infinityActivePageView', 'home'); } catch {}
            }
        }
    }

    // Defer until the rest of legacy.js has finished executing so every account
    // page opener (including window.openStudentProfilePage defined further down)
    // is registered before syncAuthProfile runs.
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => setTimeout(syncAuthProfile, 0));
    } else {
        setTimeout(syncAuthProfile, 0);
    }
})();

/* === INFINITY DATABASE POSTS SYNC === */
(function initInfinityDatabasePosts() {
    function escapeHtmlSafe(v) {
        return String(v ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function buildDbMediaHtml(post) {
        if (!post.media_url) return '';
        const normalized = normalizeExternalMediaUrl(post.media_url);
        const url = escapeHtmlSafe(normalized);
        const rawEscaped = escapeHtmlSafe(post.media_url);
        if (post.type === 'video') {
            const embedUrl = getVideoEmbedUrl(post.media_url);
            if (embedUrl) {
                return `<div class="post-media-container"><iframe src="${escapeHtmlSafe(embedUrl)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen style="width:100%; aspect-ratio:16/9; border:1px solid rgba(255,255,255,0.1); border-radius:8px; background:#000;"></iframe></div>`;
            }
            return `<div class="post-media-container"><video controls playsinline preload="metadata" referrerpolicy="no-referrer" onclick="if(event.target===this){this.paused?this.play():this.pause()}" onerror="window.handleInfinityMediaError(this, '${rawEscaped}', 'video')" src="${url}" style="width:100%; height:auto; border-radius:8px; border:1px solid rgba(255,255,255,0.1); background:#000; display:block; cursor:pointer;"></video></div>`;
        }
        if (post.type === 'audio') {
            return `<div class="post-media-container"><audio controls preload="metadata" referrerpolicy="no-referrer" onerror="window.handleInfinityMediaError(this, '${rawEscaped}', 'audio')" src="${url}" style="width:100%; margin-top:5px;"></audio></div>`;
        }
        return `<div class="post-media-container"><img src="${url}" loading="eager" decoding="async" fetchpriority="high" referrerpolicy="no-referrer" alt="Post media" onerror="window.handleInfinityImageError(this, '${rawEscaped}')" style="width:100%; height:auto; border-radius:8px; border:1px solid rgba(255,255,255,0.1); display:block;"></div>`;
    }

    window.buildDbPostCard = buildDbPostCard;
    function buildDbPostCard(post) {
        const card = document.createElement('div');
        const _typeColTokens = String(post.type || '').toLowerCase().split(',').map(t => t.trim()).filter(Boolean);
        const _typesArrTokens = Array.isArray(post.types)
            ? post.types.map(t => String(t).toLowerCase().trim()).filter(Boolean)
            : [];
        const _dbTypes = Array.from(new Set([..._typeColTokens, ..._typesArrTokens]));
        if (_dbTypes.length === 0) _dbTypes.push('text');
        const isProductDbPost = _dbTypes.includes('product') && !post.reposted_post;
        const isServiceDbPost = !isProductDbPost && _dbTypes.includes('service') && !post.reposted_post;
        card.className = (isProductDbPost || isServiceDbPost)
            ? ('social-post-card product-post-card' + (isServiceDbPost ? ' service-post-card' : ''))
            : 'social-post-card';
        card.dataset.type = _dbTypes[0] || post.type || 'text';
        card.dataset.types = _dbTypes.join(',');
        card.dataset.postId = post.id;
        card.dataset.dbSynced = 'true';
        if (post.reposted_post?.id || post.reposted_post_id) {
            card.dataset.repostedPostId = String(post.reposted_post?.id || post.reposted_post_id);
        }
        if (post.created_at) card.dataset.createdAt = String(post.created_at);

        const authorName = post.author?.display_name || post.author?.username || 'User';
        const rawHandle = post.author?.username || '';
        if (post.author?.id || post.author_id || post.user_id) card.dataset.authorId = String(post.author?.id || post.author_id || post.user_id);
        if (rawHandle) card.dataset.authorUsername = String(rawHandle).replace(/^(?:♾️|♾|∞|@)+/u, '').trim().toLowerCase();
        if (post.author?.display_name) card.dataset.authorDisplayName = String(post.author.display_name).trim().toLowerCase();
        card.dataset.authorAccountType = String(post.author?.account_type || 'personal').toLowerCase();
        if (post.author?.avatar_url) card.dataset.authorAvatar = String(post.author.avatar_url);
        if (post.author?.contact_phone) card.dataset.authorPhone = String(post.author.contact_phone);
        if (post.author?.contact_email) card.dataset.authorEmail = String(post.author.contact_email);
        if (post.author?.contact_location) card.dataset.authorLocation = String(post.author.contact_location);
        const handle = rawHandle ? (rawHandle.startsWith('∞') ? rawHandle : '∞' + rawHandle.replace(/^(?:♾️|♾|∞|@)+/u, '')) : '';
        const initial = String(authorName).replace(/^(?:♾️|♾|∞|@)+/u, '').trim().charAt(0).toUpperCase() || 'U';
        const dateLabel = post.created_at ? formatPostDateOnly(post.created_at) : formatPostDateOnly();
        const avatarTag = (post.avatar_tag && String(post.avatar_tag).trim()) ? String(post.avatar_tag).trim() : resolvePostAvatarTag(post.author);

        const likedClass = post.user_has_liked ? ' liked' : '';
        const heartIcon = post.user_has_liked ? 'fa-solid fa-heart' : 'fa-regular fa-heart';
        const repostedClass = post.user_has_reposted ? ' reposted' : '';
        const bookmarkedClass = post.user_has_bookmarked ? ' bookmarked' : '';
        const bookmarkIcon = post.user_has_bookmarked ? 'fa-solid fa-bookmark' : 'fa-regular fa-bookmark';

        card.innerHTML = `
            <div class="post-header">
                <div class="post-avatar" style="overflow:hidden;"><img src="${escapeHtmlSafe(post.author?.avatar_url || '/default-avatar.png')}" alt="${escapeHtmlSafe(authorName)}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block;" /></div>
                <div class="post-author-info">
                    <h4>${escapeHtmlSafe(authorName)}</h4>
                    <div class="post-meta-line">
                        <span class="post-avatar-handle">${escapeHtmlSafe(avatarTag)}</span>
                        <button type="button" class="post-username-info-btn" data-username="${escapeHtmlSafe(handle || authorName)}" onclick="togglePostUsernameInfo(this, event)" title="View username" aria-label="View username"><i class="fa-solid fa-circle-info"></i></button>
                        <span class="post-username-reveal" style="display:none;"></span>
                        <span class="post-date-label">${escapeHtmlSafe(dateLabel)}</span>
                    </div>
                </div>
                <button type="button" class="follow-btn${post.user_is_supporting ? ' following' : ''}" onclick="toggleFollow(this)">${post.user_is_supporting ? 'Supporting...' : '+ SUPPORT'}</button>
            </div>
            ${isProductDbPost
                ? buildProductFeedCardHtml(parseProductPostDetails(post.content, authorName, post), buildDbMediaHtml(post), Number(productCartState[`feed-prod-${post.id}`]?.quantity || 0), 'product')
                : (isServiceDbPost
                    ? buildProductFeedCardHtml(parseServicePostDetails(post.content, authorName, post), buildDbMediaHtml(post), Number(serviceCartState[`feed-svc-${post.id}`]?.quantity || 0), 'service')
                    : `${post.content ? `<div class="post-text">${sanitizeRichPostHtml(post.content)}</div>` : ''}
            ${buildDbMediaHtml(post)}`)
            }
            ${post.reposted_post ? (() => {
                const rp = post.reposted_post;
                const rpAuthor = rp.author?.display_name || rp.author?.username || 'User';
                const rpAuthorId = String(rp.author?.id || rp.author_id || '');
                const rpInitial = String(rpAuthor).replace(/^(?:♾️|♾|∞|@)+/u, '').trim().charAt(0).toUpperCase() || 'U';
                const rpDateLabel = rp.created_at ? formatPostDateOnly(rp.created_at) : '';
                const rpAvatarTag = resolvePostAvatarTag(rp.author);
                const rpHandle = rp.author?.username || rpAuthor;
                const rpSupporting = Boolean(rp.user_is_supporting);
                return `<div class="repost-origin-block">
                    <div class="repost-connector-row">
                        <svg class="repost-connector-arrow" viewBox="0 0 24 60" fill="none" aria-hidden="true">
                            <path d="M 3 0 L 3 44 Q 3 48 7 48 L 21 48" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                            <path d="M 17 44 L 22 48 L 17 52" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                        </svg>
                        <span class="repost-label">Reposted</span>
                    </div>
                    <div class="post-header repost-origin-header"${rpAuthorId ? ` data-author-id="${escapeHtmlSafe(rpAuthorId)}"` : ''}>
                        <div class="post-avatar" style="overflow:hidden;"><img src="${escapeHtmlSafe(rp.author?.avatar_url || '/default-avatar.png')}" alt="${escapeHtmlSafe(rpAuthor)}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block;" /></div>
                        <div class="post-author-info">
                            <h4>${escapeHtmlSafe(rpAuthor)}</h4>
                            <div class="post-meta-line">
                                <span class="post-avatar-handle">${escapeHtmlSafe(rpAvatarTag)}</span>
                                <button type="button" class="post-username-info-btn" data-username="${escapeHtmlSafe(rpHandle)}" onclick="togglePostUsernameInfo(this, event)" title="View username" aria-label="View username"><i class="fa-solid fa-circle-info"></i></button>
                                <span class="post-username-reveal" style="display:none;"></span>
                                <span class="post-date-label">${escapeHtmlSafe(rpDateLabel)}</span>
                            </div>
                        </div>
                        <button type="button" class="follow-btn${rpSupporting ? ' following' : ''}" data-author="${escapeHtmlSafe(rpAuthor)}"${rpAuthorId ? ` data-author-id="${escapeHtmlSafe(rpAuthorId)}"` : ''} onclick="toggleFollow(this)">${rpSupporting ? 'Supporting...' : '+ SUPPORT'}</button>
                    </div>
                    <div class="repost-origin-content">
                        ${rp.content ? `<div class="post-text">${sanitizeRichPostHtml(rp.content)}</div>` : ''}
                        ${buildDbMediaHtml(rp)}
                    </div>
                </div>`;
            })() : ''}
            <div class="post-actions">
                <div class="action-group-left">
                    <button class="action-btn${likedClass}" onclick="toggleLike(this)"><i class="${heartIcon}"></i><span class="action-count">${Number(post.like_count || 0)}</span></button>
                    <button class="action-btn" onclick="openPostComments(this.closest('.social-post-card'), this)"><i class="fa-regular fa-comment"></i><span class="action-count">${formatCommentCount(Number(post.comment_count || 0))}</span></button>
                    <button class="action-btn${repostedClass}" onclick="toggleRepost(this)"><i class="fa-solid fa-retweet"></i><span class="action-count">${Number(post.repost_count || 0)}</span></button>
                </div>
                <div class="action-group-right">
                    <button class="action-btn" onclick="handlePostContactAction('phone', this)" title="Phone"><i class="fa-solid fa-phone"></i></button>
                    <button class="action-btn" onclick="handlePostContactAction('email', this)" title="Mail"><i class="fa-solid fa-envelope"></i></button>
                    <button class="action-btn" onclick="handlePostContactAction('location', this)" title="Location"><i class="fa-solid fa-location-dot"></i></button>
                    <button class="action-btn" onclick="handlePostContactAction('whatsapp', this)" title="WhatsApp"><i class="fa-brands fa-whatsapp"></i></button>
                    <button class="action-btn" onclick="openShareModal(this)" title="Share"><i class="fa-regular fa-paper-plane"></i></button>
                    <button class="action-btn" onclick="downloadPostMedia(this)" title="Download"><i class="fa-solid fa-download"></i></button>
                </div>
            </div>
        `;
        if (typeof post.user_is_supporting !== 'boolean' && typeof window.syncSupportButtonElement === 'function') {
            window.syncSupportButtonElement(card.querySelector('.follow-btn'));
        }
        return card;
    }

    function distributeHomePostsByAccount(posts) {
        if (!Array.isArray(posts) || posts.length <= 1) return posts;
        const chronological = posts
            .filter(Boolean)
            .slice()
            .sort((a, b) => {
                const ta = a && a.created_at ? (new Date(a.created_at).getTime() || 0) : 0;
                const tb = b && b.created_at ? (new Date(b.created_at).getTime() || 0) : 0;
                return ta - tb;
            });
        const buckets = new Map();
        const accountOrder = [];
        for (const post of chronological) {
            const accountKey = String(post.author_id || post.author?.id || post.id || '');
            if (!buckets.has(accountKey)) {
                buckets.set(accountKey, []);
                accountOrder.push(accountKey);
            }
            buckets.get(accountKey).push(post);
        }
        let maxRounds = 0;
        for (const accountKey of accountOrder) {
            const len = buckets.get(accountKey).length;
            if (len > maxRounds) maxRounds = len;
        }
        const distributed = [];
        for (let round = 0; round < maxRounds; round += 1) {
            for (const accountKey of accountOrder) {
                const accountPosts = buckets.get(accountKey);
                if (accountPosts && round < accountPosts.length) {
                    distributed.push(accountPosts[round]);
                }
            }
        }
        return distributed;
    }

    window.buildDbPostCard = buildDbPostCard;
    window.renderDbFeedInto = renderDbFeedInto;
    async function renderDbFeedInto(feedId, feedType, authorId) {
        const feedEl = document.getElementById(feedId);
        if (!feedEl) return;
        if (!window.__infinityPendingFeeds) window.__infinityPendingFeeds = new Set();
        window.__infinityPendingFeeds.add(feedId);
        if (typeof window.checkActiveFeedShimmer === 'function') window.checkActiveFeedShimmer();
        try {
            const authorQs = authorId ? `&author_id=${encodeURIComponent(authorId)}` : '';
            const res = await fetch(`/api/posts/feed?feed_type=${encodeURIComponent(feedType)}${authorQs}&limit=all`, {
                credentials: 'include',
                cache: 'no-store'
            });
            if (!res.ok) {
                if (res.status === 401) {
                    feedEl.querySelectorAll('.social-post-card[data-db-synced="true"]').forEach(el => el.remove());
                }
                return;
            }
            const json = await res.json();
            if (!json.success || !Array.isArray(json.data)) return;
            const feedPosts = (feedId === 'socialFeed' && feedType === 'home')
                ? distributeHomePostsByAccount(json.data)
                : json.data;

            if (feedId === 'socialFeed' && feedType === 'home') {
                window.__infinityHomeFeedLoaded = true;
                try { localStorage.setItem('infinityCachedHomeFeedPosts', JSON.stringify(feedPosts.slice(0, 60))); } catch {}
                if (typeof window.preloadWebsiteImages === 'function') {
                    window.preloadWebsiteImages(feedPosts);
                }
            }

            feedEl.querySelectorAll('.social-post-card[data-db-synced="true"]').forEach(el => el.remove());
            const fragment = document.createDocumentFragment();
            feedPosts.forEach(post => {
                fragment.appendChild(buildDbPostCard(post));
            });
            feedEl.prepend(fragment);
            if (feedId !== 'socialFeed' && typeof window.pruneDemoPostCardsIfPublished === 'function') {
                window.pruneDemoPostCardsIfPublished(feedEl);
            }
            if (feedId === 'socialFeed' && feedType === 'home') {
                indexInfinityHomePosts(feedPosts);
                void prefetchAllSiteDataInBackground();
                if (typeof window.syncViewOnlyImagesIntoImageFeed === 'function') {
                    void window.syncViewOnlyImagesIntoImageFeed();
                }
            }
            if (typeof window.syncTargetSupportsFromDatabase === 'function') {
                void window.syncTargetSupportsFromDatabase();
            }
            if (feedId === 'socialFeed' && typeof window.ensureHomeFilteredTypeLoaded === 'function' && typeof homeHeaderSelectedType !== 'undefined' && homeHeaderSelectedType !== 'all') {
                void window.ensureHomeFilteredTypeLoaded(homeHeaderSelectedType);
            }
            if (feedId === 'socialFeed' && typeof window.applyHomeHeaderFilters === 'function' && activeView === 'home' && !feedEl.classList.contains('matrix-grid') && document.getElementById('spaceCategoryHeader')?.style.display !== 'flex') {
                window.applyHomeHeaderFilters();
            }
            if (feedId === 'userFeed' && typeof window.syncBusinessFeedHeader === 'function') {
                window.syncBusinessFeedHeader();
            }
            if (typeof window.syncProfileFeedEmptyState === 'function') {
                if (feedId === 'userFeed') {
                    window.syncProfileFeedEmptyState(feedEl, window.getActiveProfileFeedTab('#userFeedSection'), false);
                } else if (feedId === 'visitorFeed') {
                    window.syncProfileFeedEmptyState(feedEl, window.getActiveProfileFeedTab('#visitorUserFeedSection'), false);
                } else if (feedId === 'spPostsFeed') {
                    const isRo = typeof isStudentProfileReadOnly === 'function' ? isStudentProfileReadOnly() : false;
                    window.syncProfileFeedEmptyState(feedEl, window.getActiveProfileFeedTab('#spFeedSection'), isRo);
                } else if (feedId === 'apPostsFeed') {
                    window.syncProfileFeedEmptyState(feedEl, window.getActiveProfileFeedTab('#apFeedSection'), true);
                }
            }
        } catch (err) {
            console.warn('Could not load database posts:', err);
        } finally {
            if (window.__infinityPendingFeeds) window.__infinityPendingFeeds.delete(feedId);
            if (typeof window.checkActiveFeedShimmer === 'function') window.checkActiveFeedShimmer();
        }
    }

    window.preloadWebsiteImages = function (posts) {
        if (!window.__infinityPreloadedUrls) window.__infinityPreloadedUrls = new Set();
        const addUrl = (u) => {
            if (!u || typeof u !== 'string') return;
            const clean = u.trim();
            if (!clean || window.__infinityPreloadedUrls.has(clean)) return;
            window.__infinityPreloadedUrls.add(clean);
            const img = new Image();
            img.decoding = 'async';
            img.src = clean;
        };
        addUrl('/default-avatar.png');
        if (Array.isArray(posts)) {
            posts.forEach(p => {
                addUrl(p?.media_url);
                addUrl(p?.author?.avatar_url);
                addUrl(p?.reposted_post?.media_url);
                addUrl(p?.reposted_post?.author?.avatar_url);
            });
        }
    };

    function renderCachedHomeFeedImmediately() {
        try {
            const raw = localStorage.getItem('infinityCachedHomeFeedPosts');
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed) || !parsed.length) return;
            const cached = distributeHomePostsByAccount(parsed);
            const feedEl = document.getElementById('socialFeed');
            if (!feedEl) return;
            if (feedEl.querySelector('.social-post-card[data-db-synced="true"]')) return;
            const fragment = document.createDocumentFragment();
            cached.forEach(post => fragment.appendChild(buildDbPostCard(post)));
            feedEl.prepend(fragment);
            window.preloadWebsiteImages(cached);
            if (typeof window.syncProgressiveHomeFeed === 'function') window.syncProgressiveHomeFeed();
        } catch {}
    }

    window.refreshInfinityDatabaseFeeds = async function () {
        await Promise.all([
            renderDbFeedInto('socialFeed', 'home'),
            renderDbFeedInto('visitorFeed', 'mine'),
            renderDbFeedInto('userFeed', 'mine')
        ]);
    };

    let initialFeedsBooted = false;
    let initialStartupMediaCompleted = false;
    let startupOverlayMode = '';
    let mediaMonitorTimer = null;
    let feedShimmerSafetyTimer = null;

    window.closeCompanyStartupOverlay = function () {
        initialStartupMediaCompleted = true;
        startupOverlayMode = '';
        const compOv = document.getElementById('companyStartupOverlay');
        if (compOv) compOv.style.display = 'none';
        if (typeof window.checkActiveFeedShimmer === 'function') window.checkActiveFeedShimmer();
    };

    function showCompanyOverlayForOfflineOrStartup(preferStaticOffline) {
        startupOverlayMode = 'company';
        const menuOv = document.getElementById('userMenuOverlay');
        if (menuOv) menuOv.style.display = 'none';
        const compOv = document.getElementById('companyStartupOverlay');
        const compFrame = document.getElementById('companyStartupFrame');
        const targetSrc = preferStaticOffline ? '/company.html' : '/company';
        if (compFrame && compFrame.getAttribute('src') !== targetSrc) {
            compFrame.setAttribute('src', targetSrc);
        }
        if (compOv) compOv.style.display = 'block';
        hideFeedShimmerOverlay();
    }

    function openInitialStartupView() {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            initialStartupMediaCompleted = false;
            showCompanyOverlayForOfflineOrStartup(true);
            return;
        }
        initialStartupMediaCompleted = true;
        startupOverlayMode = '';
        const compOv = document.getElementById('companyStartupOverlay');
        if (compOv) compOv.style.display = 'none';
        const menuOv = document.getElementById('userMenuOverlay');
        if (menuOv) menuOv.style.display = 'none';
        const socialPage = document.getElementById('socialMediaPage');
        const homeFeed = document.getElementById('socialFeed');
        document.body.classList.remove('viewing-other-profile');
        const __initFooter = document.querySelector('.fixed-footer');
        if (__initFooter) __initFooter.style.display = 'flex';
        if (socialPage) socialPage.style.display = 'flex';
        if (homeFeed) homeFeed.style.display = 'flex';
        if (typeof window.syncProgressiveHomeFeed === 'function') window.syncProgressiveHomeFeed();
    }

    function completeInitialStartupToHome() {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
        if (initialStartupMediaCompleted) return;
        initialStartupMediaCompleted = true;
        if (startupOverlayMode === 'auth') {
            const menuOv = document.getElementById('userMenuOverlay');
            if (menuOv) menuOv.style.display = 'none';
        } else if (startupOverlayMode === 'company') {
            const compOv = document.getElementById('companyStartupOverlay');
            if (compOv) compOv.style.display = 'none';
        }
        startupOverlayMode = '';
        const socialPage = document.getElementById('socialMediaPage');
        const homeFeed = document.getElementById('socialFeed');
        if (socialPage && typeof activeView !== 'undefined' && activeView === 'home') {
            socialPage.style.display = 'flex';
        }
        if (homeFeed && typeof activeView !== 'undefined' && activeView === 'home') {
            homeFeed.style.display = 'flex';
        }
        if (typeof window.checkActiveFeedShimmer === 'function') window.checkActiveFeedShimmer();
    }

    function scheduleFailedMediaRetry(el) {
        if (!el || (el.tagName !== 'IMG' && el.tagName !== 'VIDEO')) return;
        const rawSrc = (el.getAttribute('src') || '').trim();
        if (!rawSrc || rawSrc.startsWith('data:') || rawSrc.startsWith('blob:')) return;
        const retries = Number(el.dataset.mediaRetryCount || 0);
        if (retries >= 3) {
            el.dataset.mediaFailed = 'true';
            if (el.tagName === 'IMG' && el.closest('.post-avatar') && !rawSrc.includes('/default-avatar.png')) {
                el.setAttribute('src', '/default-avatar.png');
            }
            if (typeof window.syncProgressiveHomeFeed === 'function') window.syncProgressiveHomeFeed();
            return;
        }
        if (el.dataset.mediaRetryPending === 'true') return;
        el.dataset.mediaRetryPending = 'true';
        el.dataset.mediaRetryCount = String(retries + 1);
        setTimeout(() => {
            el.dataset.mediaRetryPending = 'false';
            try {
                const base = rawSrc.replace(/([?&])_r=\d+/g, '').replace(/[?&]$/, '');
                const sep = base.includes('?') ? '&' : '?';
                el.setAttribute('src', base + sep + '_r=' + Date.now());
                if (el.tagName === 'VIDEO' && typeof el.load === 'function') el.load();
            } catch {}
        }, 600);
    }

    function hasIncompleteOrBrokenWebsiteMedia(rootEl) {
        const scope = rootEl || document;
        const imgs = scope.querySelectorAll('img');
        for (let i = 0; i < imgs.length; i++) {
            const img = imgs[i];
            if (img.closest('#feedShimmerOverlay, #companyStartupOverlay')) continue;
            const rawSrc = (img.getAttribute('src') || '').trim();
            if (!rawSrc || rawSrc === 'undefined' || rawSrc === 'null' || rawSrc === '#' || rawSrc === 'data:,') continue;
            if (rootEl) {
                const card = img.closest('.social-post-card');
                if (card && card.style.display === 'none') continue;
                if (!card && img.offsetParent === null) continue;
            } else {
                if (img.getAttribute('loading') === 'lazy' && img.offsetParent === null) continue;
            }
            if (!img.complete || img.naturalWidth === 0) {
                return true;
            }
        }
        const videos = scope.querySelectorAll('video');
        for (let i = 0; i < videos.length; i++) {
            const vid = videos[i];
            if (vid.closest('#feedShimmerOverlay, #companyStartupOverlay')) continue;
            const rawSrc = (vid.getAttribute('src') || vid.currentSrc || '').trim();
            if (!rawSrc || rawSrc === 'undefined' || rawSrc === 'null' || rawSrc === '#') continue;
            if (rootEl) {
                const card = vid.closest('.social-post-card');
                if (card && card.style.display === 'none') continue;
                if (!card && vid.offsetParent === null) continue;
            } else {
                if (vid.offsetParent === null && vid.preload === 'none') continue;
            }
            if (vid.error || vid.readyState < 1) {
                return true;
            }
        }
        return false;
    }

    function getActiveFeedContainerForShimmer() {
        const prodOv = document.getElementById('productHubOverlay');
        if (prodOv && prodOv.style.display !== 'none' && prodOv.style.display !== '') {
            return document.getElementById('productHubFeed');
        }
        const servOv = document.getElementById('serviceHubOverlay');
        if (servOv && servOv.style.display !== 'none' && servOv.style.display !== '') {
            return document.getElementById('serviceHubFeed');
        }
        const marketEl = document.getElementById('marketMatrixPage');
        const jobsEl = document.getElementById('jobsMatrixPage');
        const hubEl = document.getElementById('homeJobsHubPage');
        const workerEl = document.getElementById('workerProfileOverlay');
        if (marketEl && marketEl.style.display !== 'none' && marketEl.style.display !== '') return null;
        if (jobsEl && jobsEl.style.display !== 'none' && jobsEl.style.display !== '') return null;
        if (hubEl && hubEl.style.display !== 'none' && hubEl.style.display !== '') return null;
        if (workerEl && workerEl.style.display !== 'none' && workerEl.style.display !== '') return null;

        const apOv = document.getElementById('authorProfileOverlay');
        if (apOv && apOv.style.display !== 'none' && apOv.style.display !== '') {
            const apFeed = document.getElementById('apPostsFeed');
            if (apFeed && apFeed.offsetParent !== null) return apFeed;
            return null;
        }
        if (typeof activeView !== 'undefined') {
            if (activeView === 'user') {
                const up = document.getElementById('userProfilePage');
                if (up && up.style.display !== 'none') return document.getElementById('userFeed');
            } else if (activeView === 'visitor') {
                const vp = document.getElementById('visitorFeedPage');
                if (vp && vp.style.display !== 'none') return document.getElementById('visitorFeed');
            } else if (activeView === 'student' || activeView === 'student-readonly') {
                const sp = document.getElementById('studentProfilePage');
                const spFeed = document.getElementById('spPostsFeed');
                if (sp && sp.style.display !== 'none' && spFeed && spFeed.offsetParent !== null) return spFeed;
            } else if (activeView === 'home') {
                const smp = document.getElementById('socialMediaPage');
                const sf = document.getElementById('socialFeed');
                if (smp && smp.style.display !== 'none' && sf && sf.style.display !== 'none') return sf;
            }
        }
        return null;
    }

    function showFeedShimmerOverlay() {
        hideFeedShimmerOverlay();
    }

    function hideFeedShimmerOverlay() {
        clearTimeout(feedShimmerSafetyTimer);
        const ov = document.getElementById('feedShimmerOverlay');
        if (ov && ov.style.display !== 'none') {
            ov.style.display = 'none';
        }
    }

    function isActiveFeedStillLoading() {
        const feedEl = getActiveFeedContainerForShimmer();
        if (!feedEl) return false;
        const feedId = feedEl.id;
        if (window.__infinityPendingFeeds && window.__infinityPendingFeeds.has(feedId)) {
            return true;
        }
        return hasIncompleteOrBrokenWebsiteMedia(feedEl);
    }

    function isHomeCardMediaReady(card) {
        if (!card) return true;
        const imgs = card.querySelectorAll('.post-media-container img, img.post-image');
        for (let i = 0; i < imgs.length; i++) {
            const img = imgs[i];
            const rawSrc = (img.getAttribute('src') || '').trim();
            if (!rawSrc || rawSrc === 'undefined' || rawSrc === 'null' || rawSrc === '#' || rawSrc === 'data:,') continue;
            if (img.dataset.mediaFailed === 'true') continue;
            if (!img.complete || img.naturalWidth === 0) return false;
        }
        const videos = card.querySelectorAll('.post-media-container video, video.post-video');
        for (let i = 0; i < videos.length; i++) {
            const vid = videos[i];
            const rawSrc = (vid.getAttribute('src') || vid.currentSrc || '').trim();
            if (!rawSrc || rawSrc === 'undefined' || rawSrc === 'null' || rawSrc === '#') continue;
            if (vid.dataset.mediaFailed === 'true') continue;
            if (vid.error) continue;
            if (vid.readyState < 1) return false;
        }
        return true;
    }

    function ensureHomeTrailingShimmerEl(feedEl) {
        let box = document.getElementById('homeTrailingShimmerCards');
        if (!box) {
            box = document.createElement('div');
            box.id = 'homeTrailingShimmerCards';
            box.className = 'home-trailing-shimmer-cards';
            const srcCards = document.querySelector('#feedShimmerOverlay .feed-shimmer-cards');
            if (srcCards) {
                box.innerHTML = srcCards.innerHTML;
            } else {
                box.innerHTML = '<div class="shimmer-skeleton-card"><div class="shimmer-card-header"><div class="shimmer-author-wrap"><div class="shimmer-avatar shimmer-wave"></div><div class="shimmer-author-lines"><div class="shimmer-line-title shimmer-wave"></div><div class="shimmer-line-sub shimmer-wave"></div></div></div></div><div class="shimmer-media-box shimmer-wave"></div></div>';
            }
        }
        if (feedEl && box.parentNode !== feedEl) {
            feedEl.appendChild(box);
        }
        return box;
    }

    window.syncProgressiveHomeFeed = function () {
        const feedEl = document.getElementById('socialFeed');
        if (!feedEl) return;
        const isHomeNormalMode =
            (typeof activeView === 'undefined' || activeView === 'home') &&
            !feedEl.classList.contains('matrix-grid') &&
            document.getElementById('spaceCategoryHeader')?.style.display !== 'flex' &&
            !(typeof homeHeaderSearchQuery !== 'undefined' && Boolean(homeHeaderSearchQuery)) &&
            !(typeof homeHeaderSelectedType !== 'undefined' && homeHeaderSelectedType !== 'all');

        const existingShimmer = document.getElementById('homeTrailingShimmerCards');
        const allCards = Array.from(feedEl.querySelectorAll('.social-post-card'));

        if (!isHomeNormalMode) {
            allCards.forEach(c => c.classList.remove('progressive-pending-card'));
            if (existingShimmer) existingShimmer.style.display = 'none';
            return;
        }

        const shimmerBox = ensureHomeTrailingShimmerEl(feedEl);
        let pendingCount = 0;

        allCards.forEach(card => {
            if (card.style.display === 'none') {
                card.classList.remove('progressive-pending-card');
                return;
            }
            if (isHomeCardMediaReady(card)) {
                const wasPending = card.classList.contains('progressive-pending-card');
                card.classList.remove('progressive-pending-card');
                card.dataset.progressiveReady = 'true';
                if (wasPending && shimmerBox && shimmerBox.parentNode === feedEl) {
                    feedEl.insertBefore(card, shimmerBox);
                }
            } else {
                card.classList.add('progressive-pending-card');
                card.dataset.progressiveReady = 'false';
                pendingCount++;
            }
        });

        const isFetchingHome = Boolean(window.__infinityPendingFeeds && window.__infinityPendingFeeds.has('socialFeed'));
        if (pendingCount > 0 || isFetchingHome) {
            shimmerBox.style.display = 'flex';
            feedEl.appendChild(shimmerBox);
        } else {
            shimmerBox.style.display = 'none';
        }
    };

    window.checkActiveFeedShimmer = function () {
        if (!initialStartupMediaCompleted) {
            hideFeedShimmerOverlay();
            return;
        }
        const feedEl = getActiveFeedContainerForShimmer();
        if (!feedEl) {
            hideFeedShimmerOverlay();
            return;
        }
        const isHomeNormalMode =
            feedEl.id === 'socialFeed' &&
            !feedEl.classList.contains('matrix-grid') &&
            document.getElementById('spaceCategoryHeader')?.style.display !== 'flex';
        if (isHomeNormalMode) {
            hideFeedShimmerOverlay();
            window.syncProgressiveHomeFeed();
            return;
        }
        if (isActiveFeedStillLoading()) {
            showFeedShimmerOverlay();
        } else {
            hideFeedShimmerOverlay();
        }
    };

    let __infinityInSyncMedia = false;
    function syncGlobalMediaLoaderOverlay() {
        if (__infinityInSyncMedia) return;
        __infinityInSyncMedia = true;
        try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            showCompanyOverlayForOfflineOrStartup(true);
            return;
        }
        if (!initialStartupMediaCompleted) {
            if (!initialFeedsBooted) return;
            if (!hasIncompleteOrBrokenWebsiteMedia()) {
                completeInitialStartupToHome();
            }
            return;
        }
        if (typeof window.checkActiveFeedShimmer === 'function') {
            window.checkActiveFeedShimmer();
        }
        } finally {
            __infinityInSyncMedia = false;
        }
    }

    let __infinityMediaCheckQueued = false;
    function scheduleGlobalMediaCheck() {
        if (__infinityMediaCheckQueued) return;
        __infinityMediaCheckQueued = true;
        Promise.resolve().then(() => {
            __infinityMediaCheckQueued = false;
            syncGlobalMediaLoaderOverlay();
        });
    }

    function startContinuousWebsiteMediaMonitor() {
        if (window.__infinityMediaMonitorStarted) return;
        window.__infinityMediaMonitorStarted = true;
        window.addEventListener('offline', () => {
            initialStartupMediaCompleted = false;
            showCompanyOverlayForOfflineOrStartup(true);
        });
        window.addEventListener('online', () => {
            if (typeof window.refreshInfinityDatabaseFeeds === 'function') {
                Promise.resolve(window.refreshInfinityDatabaseFeeds()).finally(() => {
                    initialFeedsBooted = true;
                    syncGlobalMediaLoaderOverlay();
                });
            } else {
                syncGlobalMediaLoaderOverlay();
            }
        });
        document.addEventListener('error', (e) => {
            const t = e && e.target;
            if (t && (t.tagName === 'IMG' || t.tagName === 'VIDEO')) {
                scheduleFailedMediaRetry(t);
            }
        }, true);
    }

    function bootInfinityFeeds() {
        startContinuousWebsiteMediaMonitor();
        openInitialStartupView();
        renderCachedHomeFeedImmediately();
        if (typeof window.applyHomeHeaderFilters === 'function') window.applyHomeHeaderFilters();
        const urlView = new URLSearchParams(window.location.search).get('view');
        if (urlView === 'images' && typeof filterFeed === 'function') {
            filterFeed('image', document.querySelectorAll('.fixed-footer .footer-item')[0]);
        } else if (urlView === 'videos' && typeof filterFeed === 'function') {
            filterFeed('video', document.querySelectorAll('.fixed-footer .footer-item')[1]);
        } else if (urlView === 'menu' && typeof toggleMarketPage === 'function') {
            toggleMarketPage();
        } else if (urlView === 'space' && typeof toggleJobsPage === 'function') {
            toggleJobsPage();
        }
        Promise.resolve(window.refreshInfinityDatabaseFeeds()).finally(() => {
            initialFeedsBooted = true;
            syncGlobalMediaLoaderOverlay();
        });
        if (typeof window.syncViewOnlyImagesIntoImageFeed === 'function') void window.syncViewOnlyImagesIntoImageFeed();
        fetch('/api/view-only-images?category=library', { credentials: 'include' })
            .then(r => r.ok ? r.json() : null)
            .then(j => {
                if (Array.isArray(j?.data)) {
                    j.data.forEach(row => {
                        if (row?.image_url) {
                            const im = new Image();
                            im.src = row.image_url;
                        }
                    });
                }
            })
            .catch(() => {});
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootInfinityFeeds);
    } else {
        bootInfinityFeeds();
    }
})();

/* === INFINITY BUSINESS PROFILE EDITOR & DATABASE SYNC === */
(function initInfinityBusinessEditor() {
    let activeBusinessEditSection = null;
    let activeStaffCard = null;
    let businessProfileLoaded = false;

    function esc(v) {
        return String(v ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function inputStyle() {
        return 'width:100%; padding:10px 12px; background:#20222b; border:1px solid #323544; border-radius:8px; color:#fff; font-size:0.9rem; outline:none; box-sizing:border-box;';
    }

    function labelStyle() {
        return 'display:block; font-size:0.82rem; font-weight:600; color:#9aa0b4; margin-bottom:6px;';
    }

    function trashBtnStyle() {
        return 'width:38px; height:38px; border-radius:8px; border:1px solid #5c242c; background:#2c181d; color:#f87171; cursor:pointer; display:flex; align-items:center; justify-content:center; flex-shrink:0;';
    }

    function dashedAddBtnStyle() {
        return 'width:100%; padding:10px 12px; border-radius:8px; border:1px dashed #2e4b78; background:#141e2e; color:#4da6ff; font-weight:700; font-size:0.88rem; cursor:pointer; text-align:center;';
    }

    function showModalError(msg) {
        const el = document.getElementById('businessEditModalStatus');
        if (!el) return;
        if (!msg) {
            el.style.display = 'none';
            el.textContent = '';
        } else {
            el.style.display = 'block';
            el.textContent = msg;
        }
    }

    function readListingsFromDom() {
        const container = document.getElementById('listings-display');
        if (!container) return [];
        return Array.from(container.querySelectorAll('a.business-link-box')).map(a => {
            const iconEl = a.querySelector('i');
            const bgClass = Array.from(a.classList).find(c => c.startsWith('business-bg-')) || 'business-bg-web';
            return {
                name: a.textContent.trim(),
                url: a.getAttribute('href') || '#',
                bgClass,
                iconClass: iconEl ? iconEl.className : 'fa-solid fa-bag-shopping'
            };
        });
    }

    function renderListings(items) {
        const container = document.getElementById('listings-display');
        if (!container) return;
        if (!items.length) {
            container.innerHTML = '<span style="color:#8888a0; font-size:0.85rem;">No listings added yet.</span>';
            return;
        }
        container.innerHTML = items.map(item => {
            const nameLower = String(item.name || '').toLowerCase();
            let bgClass = item.bgClass || 'business-bg-web';
            let iconClass = item.iconClass || 'fa-solid fa-bag-shopping';
            if (nameLower.includes('swiggy')) { bgClass = 'business-bg-swiggy'; iconClass = 'fa-solid fa-bag-shopping'; }
            else if (nameLower.includes('zomato')) { bgClass = 'business-bg-zomato'; iconClass = 'fa-solid fa-burger'; }
            return `<a href="${esc(item.url || '#')}" target="_blank" rel="noopener noreferrer" class="business-link-box ${esc(bgClass)}"><i class="${esc(iconClass)}"></i> ${esc(item.name)}</a>`;
        }).join('');
    }

    function readDeliveryFromDom() {
        const container = document.getElementById('delivery-display');
        if (!container) return [];
        return Array.from(container.querySelectorAll('.business-delivery-tag'))
            .map(el => el.textContent.trim())
            .filter(Boolean);
    }

    function renderDelivery(places) {
        const container = document.getElementById('delivery-display');
        if (!container) return;
        if (!places.length) {
            container.innerHTML = '<span style="color:#8888a0; font-size:0.85rem;">No delivery places added.</span>';
            return;
        }
        container.innerHTML = places.map(p =>
            `<span class="business-delivery-tag"><i class="fa-solid fa-location-dot"></i> ${esc(p)}</span>`
        ).join('');
    }

    function readSocialFromDom() {
        const container = document.getElementById('social-display');
        if (!container) return [];
        return Array.from(container.querySelectorAll('a.business-link-box')).map(a => {
            const iconEl = a.querySelector('i');
            const bgClass = Array.from(a.classList).find(c => c.startsWith('business-bg-')) || 'business-bg-web';
            return {
                label: a.textContent.trim(),
                url: a.getAttribute('href') || '#',
                bgClass,
                iconClass: iconEl ? iconEl.className : 'fa-solid fa-link'
            };
        });
    }

    function guessSocialMeta(label) {
        const l = String(label || '').toLowerCase();
        if (l.includes('map')) return { bgClass: 'business-bg-maps', iconClass: 'fa-solid fa-location-dot' };
        if (l.includes('mail')) return { bgClass: 'business-bg-mail', iconClass: 'fa-solid fa-envelope' };
        if (l.includes('app')) return { bgClass: 'business-bg-app', iconClass: 'fa-solid fa-mobile-screen' };
        if (l.includes('call') || l.includes('phone')) return { bgClass: 'business-bg-call', iconClass: 'fa-solid fa-phone' };
        if (l.includes('youtube') || l === 'yt') return { bgClass: 'business-bg-yt', iconClass: 'fa-brands fa-youtube' };
        if (l.includes('twitter') || l === 'x') return { bgClass: 'business-bg-twitter', iconClass: 'fa-brands fa-x-twitter' };
        if (l.includes('linkedin')) return { bgClass: 'business-bg-linkedin', iconClass: 'fa-brands fa-linkedin-in' };
        if (l.includes('insta')) return { bgClass: 'business-bg-insta', iconClass: 'fa-brands fa-instagram' };
        if (l.includes('telegram')) return { bgClass: 'business-bg-telegram', iconClass: 'fa-brands fa-telegram' };
        if (l.includes('wa') || l.includes('whatsapp')) return { bgClass: 'business-bg-wa-channel', iconClass: 'fa-brands fa-whatsapp' };
        if (l.includes('facebook') || l === 'fb') return { bgClass: 'business-bg-facebook', iconClass: 'fa-brands fa-facebook-f' };
        return { bgClass: 'business-bg-web', iconClass: 'fa-solid fa-globe' };
    }

    function renderSocial(links) {
        const container = document.getElementById('social-display');
        if (!container) return;
        if (!links.length) {
            container.innerHTML = '<span style="color:#8888a0; font-size:0.85rem;">No social links added.</span>';
            return;
        }
        container.innerHTML = links.map(link => {
            const guessed = guessSocialMeta(link.label);
            const bgClass = link.bgClass || guessed.bgClass;
            const iconClass = link.iconClass || guessed.iconClass;
            const href = link.url || '#';
            const isExternal = /^https?:/i.test(href);
            return `<a href="${esc(href)}" ${isExternal ? 'target="_blank" rel="noopener noreferrer"' : ''} class="business-link-box ${esc(bgClass)}"><i class="${esc(iconClass)}"></i> ${esc(link.label)}</a>`;
        }).join('');
    }

    function readReviewsFromDom() {
        const container = document.getElementById('reviews-display');
        if (!container) return [];
        return Array.from(container.querySelectorAll('.business-review-item')).map(item => ({
            reviewer: item.querySelector('.business-reviewer-name')?.textContent.trim() || 'Reviewer',
            date: item.querySelector('.business-review-date')?.textContent.trim() || 'Recently',
            stars: item.querySelectorAll('.business-rating-stars i.fa-star').length || 5,
            comment: item.querySelector('.business-review-comment')?.textContent.trim() || ''
        }));
    }

    function renderStarsHtml(count) {
        const n = Math.max(1, Math.min(5, Math.round(Number(count) || 5)));
        return Array.from({ length: n }, () => '<i class="fa-solid fa-star"></i>').join('');
    }

    function renderReviews(ratingScore, reviewCountText, reviews) {
        const ratingEl = document.getElementById('display-rating');
        const starsEl = document.getElementById('display-rating-stars');
        const countEl = document.getElementById('display-review-count');
        const listEl = document.getElementById('reviews-display');

        if (ratingEl && ratingScore) {
            const clean = String(ratingScore).includes('/') ? ratingScore : `${ratingScore} / 5`;
            ratingEl.textContent = clean;
            const numeric = parseFloat(String(ratingScore));
            if (starsEl && !Number.isNaN(numeric)) starsEl.innerHTML = renderStarsHtml(numeric);
        }
        if (countEl && reviewCountText !== undefined && reviewCountText !== null) {
            const textStr = String(reviewCountText).trim();
            countEl.textContent = /^\d+$/.test(textStr) ? `Based on ${textStr} verified reviews` : textStr;
        }
        if (listEl && Array.isArray(reviews)) {
            listEl.innerHTML = reviews.map(r => `
                <div class="business-review-item">
                    <div class="business-reviewer-header">
                        <span class="business-reviewer-name">${esc(r.reviewer || 'Reviewer')}</span>
                        <span class="business-review-date">${esc(r.date || 'Recently')}</span>
                    </div>
                    <div class="business-rating-stars" style="font-size:.75rem;margin-bottom:4px;">
                        ${renderStarsHtml(r.stars || 5)}
                    </div>
                    <p class="business-review-comment">${esc(r.comment || '')}</p>
                </div>
            `).join('');
        }
    }

    function readStaffFromDom() {
        const container = document.getElementById('staff-roles-container');
        if (!container) return [];
        return Array.from(container.querySelectorAll('.business-staff-role-card')).map(card => ({
            name: card.querySelector('.business-staff-name')?.textContent.trim() || 'Staff',
            role: card.querySelector('.business-staff-role-title')?.textContent.trim() || 'Role',
            count: card.querySelector('.business-staff-count-badge')?.textContent.trim() || '1'
        }));
    }

    function renderStaff(roles) {
        const container = document.getElementById('staff-roles-container');
        if (!container) return;
        if (!roles.length) {
            container.innerHTML = '<div style="color:#8888a0; font-size:0.88rem; padding:12px 0;">No staff roles added yet.</div>';
            return;
        }
        container.innerHTML = roles.map(item => {
            const initial = (String(item.name || 'S').trim().charAt(0) || 'S').toUpperCase();
            const countNum = parseInt(String(item.count || '1'), 10) || 1;
            const iconClass = countNum > 1 ? 'fa-solid fa-users' : 'fa-solid fa-user';
            return `
                <div class="business-staff-role-card">
                    <div class="business-staff-avatar">${esc(initial)}</div>
                    <div class="business-staff-info">
                        <div class="business-staff-name">${esc(item.name)}</div>
                        <div class="business-staff-role-title">${esc(item.role)}</div>
                    </div>
                    <div class="business-staff-actions">
                        <span class="business-staff-count-badge">
                            <i class="${iconClass}"></i>
                            ${esc(item.count)}
                        </span>
                        <button class="business-btn-icon-action" onclick="openBusinessEditor('editStaff', this)">
                            <i class="fa-solid fa-pen"></i>
                        </button>
                        <button class="business-btn-icon-action business-btn-icon-danger" onclick="deleteBusinessStaffRole(this)">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </div>
                </div>
            `;
        }).join('');
    }

    function readWorkingHoursFromDom() {
        const el = document.getElementById('display-prof-hours');
        if (!el) return { weekday: '8:00 AM – 9:00 PM', sunday: '9:00 AM – 2:00 PM' };
        const text = el.innerText || '';
        const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
        const weekday = (lines[0] || '').replace(/^Monday\s*[–-]\s*Saturday:\s*/i, '') || '8:00 AM – 9:00 PM';
        const sunday = (lines[1] || '').replace(/^Sunday:\s*/i, '') || '9:00 AM – 2:00 PM';
        return { weekday, sunday };
    }

    function renderWorkingHours(weekday, sunday) {
        const el = document.getElementById('display-prof-hours');
        if (!el) return;
        el.innerHTML = `<b style="color:#fff;">Monday – Saturday:</b> ${esc(weekday || '8:00 AM – 9:00 PM')}<br><b style="color:#fff;">Sunday:</b> ${esc(sunday || '9:00 AM – 2:00 PM')}`;
    }

    window.syncBusinessFeedHeader = function () {
        const userFeedSection = document.getElementById('userFeedSection');
        if (!userFeedSection) return;

        const businessName = (document.getElementById('display-prof-name')?.textContent || '').trim() || 'BUSINESS NAME';
        const aboutRaw = (document.getElementById('display-prof-about')?.textContent || '').trim();
        const aboutText = aboutRaw === 'Write here about your business' ? '' : aboutRaw;

        const nameTitle = userFeedSection.querySelector('.profile-name-title');
        if (nameTitle && nameTitle.firstChild) {
            nameTitle.firstChild.nodeValue = businessName + ' ';
        }

        const aboutTag = userFeedSection.querySelector('.profile-about-tag');
        if (aboutTag) {
            aboutTag.textContent = 'About:';
        }

        const initials = businessName
            .split(/\s+/)
            .map(part => part.charAt(0))
            .join('')
            .slice(0, 2)
            .toUpperCase() || 'B';

        let bizAvatarUrl = '';
        try {
            const parsed = JSON.parse(localStorage.getItem('userData') || 'null');
            bizAvatarUrl = String(parsed?.profile?.avatar_url || '').trim();
        } catch {}
        userFeedSection.querySelectorAll('#userFeed .social-post-card:not([data-db-synced="true"]) .post-avatar').forEach(avatar => {
            if (bizAvatarUrl) {
                avatar.innerHTML = `<img src="${escapeHtml(bizAvatarUrl)}" alt="${escapeHtml(businessName)}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block;" />`;
                avatar.style.overflow = 'hidden';
            } else {
                avatar.textContent = initials;
            }
        });
        userFeedSection.querySelectorAll('#userFeed .post-author-info h4').forEach(author => {
            if (author.firstChild) {
                author.firstChild.nodeValue = businessName + ' ';
            }
        });
    };

    function applyBusinessDataToDom(data) {
        if (!data) return;
        if (data.banner_url) {
            const img = document.getElementById('display-profile-banner-img');
            if (img) {
                const isData = String(data.banner_url).startsWith('data:');
                img.src = (!isData && typeof normalizeExternalMediaUrl === 'function')
                    ? normalizeExternalMediaUrl(data.banner_url)
                    : data.banner_url;
            }
        }
        if (data.business_name) {
            const el = document.getElementById('display-prof-name');
            if (el) el.textContent = data.business_name;
        }
        if (data.tagline) {
            const el = document.getElementById('display-prof-tagline');
            if (el) el.textContent = data.tagline;
        }
        if (data.about_business) {
            const el = document.getElementById('display-prof-about');
            if (el) el.textContent = data.about_business;
        }
        if (data.about_owner) {
            const el = document.getElementById('display-prof-owner');
            if (el) el.textContent = data.about_owner;
        }
        if (data.business_avatar !== undefined) {
            const el = document.getElementById('display-prof-avatar');
            if (el) el.textContent = data.business_avatar || 'Write your industries (e.g. real estate, legal, teaching, healthcare)';
            try {
                const uid = (typeof getBusinessCatalogUserId === 'function' ? getBusinessCatalogUserId() : '') || 'default';
                localStorage.setItem('infinity_business_avatar_' + uid, String(data.business_avatar || ''));
            } catch {}
        }
        if (data.phone_number) {
            const el = document.getElementById('display-prof-phone');
            if (el) el.textContent = data.phone_number;
        }
        if (data.location) {
            const el = document.getElementById('display-prof-location');
            if (el) el.textContent = data.location;
        }
        if (data.area_of_region) {
            const el = document.getElementById('display-prof-region');
            if (el) el.textContent = data.area_of_region;
        }
        if (data.mail) {
            const el = document.getElementById('display-prof-mail');
            if (el) el.textContent = data.mail;
        }
        if (data.working_hours_weekday || data.working_hours_sunday) {
            renderWorkingHours(data.working_hours_weekday, data.working_hours_sunday);
        }
        if (Array.isArray(data.listings) && data.listings.length > 0) {
            renderListings(data.listings);
        }
        if (Array.isArray(data.delivery_places) && data.delivery_places.length > 0) {
            renderDelivery(data.delivery_places);
        }
        if (Array.isArray(data.social_links) && data.social_links.length > 0) {
            renderSocial(data.social_links);
        }
        if (data.rating_score || data.review_count_text || (Array.isArray(data.reviews) && data.reviews.length > 0)) {
            renderReviews(data.rating_score, data.review_count_text, Array.isArray(data.reviews) && data.reviews.length > 0 ? data.reviews : null);
        }
        if (Array.isArray(data.staff_roles) && data.staff_roles.length > 0) {
            renderStaff(data.staff_roles);
        }
        window.syncBusinessFeedHeader();
    }

    async function persistBusinessPatch(patch) {
        const res = await fetch('/api/business/profile', {
            method: 'PUT',
            credentials: 'include',
            keepalive: true,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patch)
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) {
            throw new Error(json?.error?.message || (res.status === 401 ? 'Please sign in to save your business changes.' : 'Could not save changes to database.'));
        }
        return json.data;
    }

    function readFileAsDataUrl(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Failed to read selected image file.'));
            reader.readAsDataURL(file);
        });
    }

    window.loadBusinessProfileFromDatabase = async function () {
        try {
            const uid = (typeof getBusinessCatalogUserId === 'function' ? getBusinessCatalogUserId() : '') || '';
            const url = '/api/business/profile' + (uid ? ('?user_id=' + encodeURIComponent(uid)) : '');
            const res = await fetch(url, { credentials: 'include', cache: 'no-store' });
            if (!res.ok) return;
            const json = await res.json();
            if (json && json.success && json.data) {
                if (json.data.business_avatar === undefined || json.data.business_avatar === null) {
                    try {
                        const cached = localStorage.getItem('infinity_business_avatar_' + (uid || 'default'));
                        if (cached !== null && cached !== '') json.data.business_avatar = cached;
                    } catch {}
                }
                applyBusinessDataToDom(json.data);
                businessProfileLoaded = true;
            } else {
                const aboutEl = document.getElementById('display-prof-about');
                const ownerEl = document.getElementById('display-prof-owner');
                const nameEl = document.getElementById('display-prof-name');
                const tagEl = document.getElementById('display-prof-tagline');
                if (aboutEl) aboutEl.textContent = 'No business description added yet.';
                if (ownerEl) ownerEl.textContent = 'No owner details added yet.';
                const avatarBizEl = document.getElementById('display-prof-avatar');
                if (avatarBizEl) avatarBizEl.textContent = 'Write your industries (e.g. real estate, legal, teaching, healthcare)';
                if (nameEl) nameEl.textContent = 'BUSINESS NAME';
                if (tagEl) tagEl.textContent = '"BUSINESS TAGLINE"';
            }
        } catch (err) {
            console.warn('Could not load business profile:', err);
        }
    };

    window.closeBusinessEditor = function () {
        const modal = document.getElementById('businessEditModal');
        if (modal) modal.style.display = 'none';
        activeBusinessEditSection = null;
        activeStaffCard = null;
        showModalError('');
    };

    window.addBusinessListingEditRow = function (name = '', url = '') {
        const list = document.getElementById('bizListingRowsList');
        if (!list) return;
        const row = document.createElement('div');
        row.className = 'biz-listing-edit-row';
        row.style.cssText = 'display:flex; gap:8px; align-items:center;';
        row.innerHTML = `
            <input type="text" class="listing-name" value="${esc(name)}" placeholder="Platform (e.g. Swiggy)" style="${inputStyle()} flex:1;">
            <input type="url" class="listing-url" value="${esc(url)}" placeholder="https://..." style="${inputStyle()} flex:1.3;">
            <button type="button" onclick="this.closest('.biz-listing-edit-row').remove()" style="${trashBtnStyle()}" title="Remove listing"><i class="fa-solid fa-trash"></i></button>
        `;
        list.appendChild(row);
    };

    window.addBusinessDeliveryEditRow = function (place = '') {
        const list = document.getElementById('bizDeliveryRowsList');
        if (!list) return;
        const row = document.createElement('div');
        row.className = 'biz-delivery-edit-row';
        row.style.cssText = 'display:flex; gap:8px; align-items:center;';
        row.innerHTML = `
            <input type="text" class="delivery-name" value="${esc(place)}" placeholder="Enter delivery area..." style="${inputStyle()} flex:1;">
            <button type="button" onclick="this.closest('.biz-delivery-edit-row').remove()" style="${trashBtnStyle()}" title="Remove area"><i class="fa-solid fa-trash"></i></button>
        `;
        list.appendChild(row);
    };

    window.addBusinessReviewEditRow = function (reviewer = '', date = '', stars = 5, comment = '') {
        const list = document.getElementById('bizReviewsRowsList');
        if (!list) return;
        const row = document.createElement('div');
        row.className = 'biz-review-edit-row';
        row.style.cssText = 'background:#13141a; border:1px solid #2b2d38; border-radius:10px; padding:12px; display:flex; flex-direction:column; gap:8px;';
        row.innerHTML = `
            <div style="display:flex; gap:8px;">
                <input type="text" class="rev-name" value="${esc(reviewer)}" placeholder="Reviewer name" style="${inputStyle()} flex:1.6;">
                <input type="number" class="rev-stars" min="1" max="5" value="${esc(stars)}" style="${inputStyle()} width:68px; flex:none;">
            </div>
            <input type="text" class="rev-date" value="${esc(date)}" placeholder="Date (e.g. 2 days ago)" style="${inputStyle()}">
            <textarea class="rev-comment" rows="2" placeholder="Review comment..." style="${inputStyle()} resize:vertical;">${esc(comment)}</textarea>
            <button type="button" onclick="this.closest('.biz-review-edit-row').remove()" style="width:100%; padding:8px 12px; border-radius:8px; border:1px solid #5c242c; background:#2c181d; color:#f87171; font-weight:700; font-size:0.84rem; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px;"><i class="fa-solid fa-trash"></i> Remove Review</button>
        `;
        list.appendChild(row);
    };

    window.openBusinessEditor = function (section, triggerEl) {
        const modal = document.getElementById('businessEditModal');
        const titleEl = document.getElementById('businessEditModalTitle');
        const subtitleEl = document.getElementById('businessEditModalSubtitle');
        const bodyEl = document.getElementById('businessEditModalBody');
        const saveBtn = document.getElementById('businessEditSaveBtn');
        if (!modal || !titleEl || !bodyEl) return;

        activeBusinessEditSection = section;
        activeStaffCard = triggerEl ? triggerEl.closest('.business-staff-role-card') : null;
        showModalError('');
        bodyEl.innerHTML = '';
        if (subtitleEl) {
            subtitleEl.style.display = 'none';
            subtitleEl.textContent = '';
        }
        if (saveBtn) saveBtn.textContent = 'Save Changes';

        const setSub = (txt) => {
            if (!subtitleEl) return;
            subtitleEl.textContent = txt;
            subtitleEl.style.display = 'block';
        };

        if (section === 'banner') {
            titleEl.textContent = 'Update Profile Banner Image';
            if (saveBtn) saveBtn.textContent = 'Update Image';
            const currentSrc = document.getElementById('display-profile-banner-img')?.getAttribute('src') || '';
            bodyEl.innerHTML = `
                <div>
                    <label style="${labelStyle()}">Upload Banner Image</label>
                    <input type="file" id="bizEditBannerFile" accept="image/*" style="${inputStyle()} padding:8px 10px;">
                </div>
            `;
        } else if (section === 'header') {
            titleEl.textContent = 'Edit Business Header';
            const currentName = document.getElementById('display-prof-name')?.textContent.trim() || '';
            const currentTagline = document.getElementById('display-prof-tagline')?.textContent.trim() || '';
            bodyEl.innerHTML = `
                <div>
                    <label style="${labelStyle()}">Business Name</label>
                    <input type="text" id="bizEditName" value="${esc(currentName)}" placeholder="BUSINESS NAME" style="${inputStyle()}">
                </div>
                <div>
                    <label style="${labelStyle()}">Tagline</label>
                    <input type="text" id="bizEditTagline" value="${esc(currentTagline)}" placeholder='"BUSINESS TAGLINE"' style="${inputStyle()}">
                </div>
            `;
        } else if (section === 'about') {
            titleEl.textContent = 'Edit About Business';
            setSub('Update the main description customers see about your business.');
            const currentAbout = document.getElementById('display-prof-about')?.textContent.trim() || '';
            bodyEl.innerHTML = `
                <div>
                    <label style="${labelStyle()}">Business Description</label>
                    <textarea id="bizEditAbout" rows="5" placeholder="Write here about your business" style="${inputStyle()} resize:vertical;">${esc(currentAbout)}</textarea>
                </div>
            `;
        } else if (section === 'owner') {
            titleEl.textContent = 'Edit Business Owner';
            setSub('Add information about the entrepreneur or business owner.');
            const currentOwner = document.getElementById('display-prof-owner')?.textContent.trim() || '';
            bodyEl.innerHTML = `
                <div>
                    <label style="${labelStyle()}">Owner Information</label>
                    <textarea id="bizEditOwner" rows="5" placeholder="Write about the business owner" style="${inputStyle()} resize:vertical;">${esc(currentOwner)}</textarea>
                </div>
            `;
        } else if (section === 'avatar') {
            titleEl.textContent = 'Choose "Avatar"';
            setSub('Write your business industries (e.g. real estate, legal, teaching, healthcare).');
            const currentVal = document.getElementById('display-prof-avatar')?.textContent.trim() || '';
            const cleanVal = currentVal.startsWith('Write your industries') ? '' : currentVal;
            bodyEl.innerHTML = `
                <div>
                    <label style="${labelStyle()}">Industries / Avatar</label>
                    <textarea id="bizEditAvatar" rows="3" placeholder="e.g. real estate, legal, teaching, healthcare" style="${inputStyle()} resize:vertical;">${esc(cleanVal)}</textarea>
                </div>
            `;
        } else if (section === 'phone') {
            titleEl.textContent = 'Edit Phone Number';
            const currentVal = document.getElementById('display-prof-phone')?.textContent.trim() || '';
            const cleanVal = currentVal === 'Add phone number' ? '' : currentVal;
            bodyEl.innerHTML = `
                <div>
                    <label style="${labelStyle()}">Phone Number</label>
                    <input type="tel" id="bizEditPhone" value="${esc(cleanVal)}" placeholder="Enter phone number" style="${inputStyle()}">
                </div>
            `;
        } else if (section === 'location') {
            titleEl.textContent = 'Edit Location';
            const currentVal = document.getElementById('display-prof-location')?.textContent.trim() || '';
            const cleanVal = currentVal === 'Add business location' ? '' : currentVal;
            bodyEl.innerHTML = `
                <div>
                    <label style="${labelStyle()}">Location</label>
                    <input type="text" id="bizEditLocation" value="${esc(cleanVal)}" placeholder="Enter business location" style="${inputStyle()}">
                </div>
            `;
        } else if (section === 'region') {
            titleEl.textContent = 'Edit Area of Region';
            const currentVal = document.getElementById('display-prof-region')?.textContent.trim() || '';
            const cleanVal = (currentVal === 'Add service coverage region' || currentVal === 'Not provided') ? '' : currentVal;
            bodyEl.innerHTML = `
                <div>
                    <label style="${labelStyle()}">Area of Region (Service Coverage)</label>
                    <input type="text" id="bizEditRegion" value="${esc(cleanVal)}" placeholder="e.g. All around Vijayawada, Guntur..." style="${inputStyle()}">
                </div>
            `;
        } else if (section === 'mail') {
            titleEl.textContent = 'Edit Mail';
            const currentVal = document.getElementById('display-prof-mail')?.textContent.trim() || '';
            const cleanVal = currentVal === 'Add business email' ? '' : currentVal;
            bodyEl.innerHTML = `
                <div>
                    <label style="${labelStyle()}">Mail</label>
                    <input type="email" id="bizEditMail" value="${esc(cleanVal)}" placeholder="Enter business email" style="${inputStyle()}">
                </div>
            `;
        } else if (section === 'hours') {
            titleEl.textContent = 'Edit Working Hours';
            setSub('Set your business opening and closing schedule.');
            const hours = readWorkingHoursFromDom();
            bodyEl.innerHTML = `
                <div>
                    <label style="${labelStyle()}">Monday – Saturday</label>
                    <input type="text" id="bizEditHoursWeekday" value="${esc(hours.weekday)}" placeholder="8:00 AM – 9:00 PM" style="${inputStyle()}">
                </div>
                <div>
                    <label style="${labelStyle()}">Sunday</label>
                    <input type="text" id="bizEditHoursSunday" value="${esc(hours.sunday)}" placeholder="9:00 AM – 2:00 PM" style="${inputStyle()}">
                </div>
            `;
        } else if (section === 'addListing' || section === 'dropListing') {
            activeBusinessEditSection = 'listings';
            titleEl.textContent = 'Add / Drop Listings';
            setSub('Add new platforms or drop existing platforms where your business is listed.');
            if (saveBtn) saveBtn.textContent = 'Save Listings';
            const listings = readListingsFromDom();
            bodyEl.innerHTML = `
                <div id="bizListingRowsList" style="display:flex; flex-direction:column; gap:8px;"></div>
                <button type="button" onclick="addBusinessListingEditRow()" style="${dashedAddBtnStyle()}">+ Add Listing</button>
            `;
            listings.forEach(item => window.addBusinessListingEditRow(item.name, item.url));
            if (section === 'addListing' && listings.length === 0) window.addBusinessListingEditRow();
        } else if (section === 'delivery') {
            titleEl.textContent = 'Edit Delivery Places';
            setSub('Add the areas, cities, or locations where your business provides delivery.');
            const places = readDeliveryFromDom();
            bodyEl.innerHTML = `
                <div id="bizDeliveryRowsList" style="display:flex; flex-direction:column; gap:8px;"></div>
                <button type="button" onclick="addBusinessDeliveryEditRow()" style="${dashedAddBtnStyle()}">+ Add Delivery Area</button>
            `;
            places.forEach(p => window.addBusinessDeliveryEditRow(p));
            if (!places.length) window.addBusinessDeliveryEditRow();
        } else if (section === 'social') {
            titleEl.textContent = 'Edit Social Media';
            setSub('Update your business social and contact links.');
            const links = readSocialFromDom();
            bodyEl.innerHTML = `
                <div id="bizSocialGrid" style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                    ${links.map(l => `
                        <input type="text" class="social-url-input" data-label="${esc(l.label)}" data-bg="${esc(l.bgClass || '')}" data-icon="${esc(l.iconClass || '')}" value="${esc(l.url)}" placeholder="${esc(l.label)} URL" title="${esc(l.label)}" style="${inputStyle()} font-size:0.82rem; padding:8px 10px;">
                    `).join('')}
                </div>
            `;
        } else if (section === 'reviews') {
            titleEl.textContent = 'Edit Reviews & Ratings';
            const ratingRaw = document.getElementById('display-rating')?.textContent.trim() || '4.8 / 5';
            const ratingNum = ratingRaw.split('/')[0].trim();
            const countRaw = document.getElementById('display-review-count')?.textContent.trim() || '124';
            const countMatch = countRaw.match(/\d+/);
            const countNum = countMatch ? countMatch[0] : '0';
            const reviews = readReviewsFromDom();
            bodyEl.innerHTML = `
                <div>
                    <label style="${labelStyle()}">Overall Rating</label>
                    <input type="text" id="bizEditRatingScore" value="${esc(ratingNum)}" placeholder="4.8" style="${inputStyle()}">
                </div>
                <div>
                    <label style="${labelStyle()}">Number of Verified Reviews</label>
                    <input type="number" min="0" id="bizEditReviewCount" value="${esc(countNum)}" placeholder="0" style="${inputStyle()}">
                </div>
                <div>
                    <label style="${labelStyle()}">Customer Reviews</label>
                    <div id="bizReviewsRowsList" style="display:flex; flex-direction:column; gap:10px;"></div>
                </div>
                <button type="button" onclick="addBusinessReviewEditRow()" style="${dashedAddBtnStyle()}">+ Add Review</button>
            `;
            reviews.forEach(r => window.addBusinessReviewEditRow(r.reviewer, r.date, r.stars, r.comment));
        } else if (section === 'addStaff' || section === 'editStaff') {
            const isEdit = section === 'editStaff' && activeStaffCard;
            titleEl.textContent = isEdit ? 'Edit Staff Role' : 'Add Staff Role';
            const curName = isEdit ? (activeStaffCard.querySelector('.business-staff-name')?.textContent.trim() || '') : '';
            const curRole = isEdit ? (activeStaffCard.querySelector('.business-staff-role-title')?.textContent.trim() || '') : '';
            const curCount = isEdit ? (activeStaffCard.querySelector('.business-staff-count-badge')?.textContent.trim() || '1') : '1';
            bodyEl.innerHTML = `
                <div>
                    <label style="${labelStyle()}">Staff / Role Name</label>
                    <input type="text" id="bizEditStaffName" value="${esc(curName)}" placeholder="e.g. Delivery Persons" style="${inputStyle()}">
                </div>
                <div>
                    <label style="${labelStyle()}">Operation / Description</label>
                    <input type="text" id="bizEditStaffRole" value="${esc(curRole)}" placeholder="e.g. On Door Delivery" style="${inputStyle()}">
                </div>
                <div>
                    <label style="${labelStyle()}">Count</label>
                    <input type="number" min="1" id="bizEditStaffCount" value="${esc(curCount)}" style="${inputStyle()}">
                </div>
            `;
        }

        modal.style.display = 'flex';
    };

    window.saveBusinessEditor = async function () {
        if (!activeBusinessEditSection) return;
        const saveBtn = document.getElementById('businessEditSaveBtn');
        const origLabel = saveBtn ? saveBtn.textContent : 'Save Changes';
        showModalError('');
        if (saveBtn) {
            saveBtn.disabled = true;
            saveBtn.textContent = 'Saving...';
        }

        try {
            let patch = {};

            if (activeBusinessEditSection === 'banner') {
                const fileInput = document.getElementById('bizEditBannerFile');
                const urlInput = document.getElementById('bizEditBannerUrl');
                let finalUrl = (urlInput?.value || '').trim();
                if (fileInput && fileInput.files && fileInput.files[0]) {
                    finalUrl = await window.uploadImageToImgBB(fileInput.files[0], 'banner');
                }
                if (!finalUrl) throw new Error('Please choose an image file or paste an image URL.');
                const img = document.getElementById('display-profile-banner-img');
                if (img) {
                    img.src = (!finalUrl.startsWith('data:') && typeof normalizeExternalMediaUrl === 'function')
                        ? normalizeExternalMediaUrl(finalUrl)
                        : finalUrl;
                }
                patch = { banner_url: finalUrl };
            } else if (activeBusinessEditSection === 'header') {
                const name = (document.getElementById('bizEditName')?.value || '').trim() || 'BUSINESS NAME';
                const tagline = (document.getElementById('bizEditTagline')?.value || '').trim() || '"BUSINESS TAGLINE"';
                const nameEl = document.getElementById('display-prof-name');
                const tagEl = document.getElementById('display-prof-tagline');
                if (nameEl) nameEl.textContent = name;
                if (tagEl) tagEl.textContent = tagline;
                window.syncBusinessFeedHeader();
                patch = { business_name: name, tagline };
            } else if (activeBusinessEditSection === 'about') {
                const about = (document.getElementById('bizEditAbout')?.value || '').trim();
                const el = document.getElementById('display-prof-about');
                if (el) el.textContent = about || 'Write here about your business';
                window.syncBusinessFeedHeader();
                patch = { about_business: about };
            } else if (activeBusinessEditSection === 'owner') {
                const owner = (document.getElementById('bizEditOwner')?.value || '').trim();
                const el = document.getElementById('display-prof-owner');
                if (el) el.textContent = owner || 'Write about the business owner';
                patch = { about_owner: owner };
            } else if (activeBusinessEditSection === 'avatar') {
                const val = (document.getElementById('bizEditAvatar')?.value || '').trim();
                const el = document.getElementById('display-prof-avatar');
                if (el) el.textContent = val || 'Write your industries (e.g. real estate, legal, teaching, healthcare)';
                try {
                    const uid = (typeof getBusinessCatalogUserId === 'function' ? getBusinessCatalogUserId() : '') || 'default';
                    localStorage.setItem('infinity_business_avatar_' + uid, val);
                } catch {}
                patch = { business_avatar: val };
            } else if (activeBusinessEditSection === 'phone') {
                const val = (document.getElementById('bizEditPhone')?.value || '').trim();
                const el = document.getElementById('display-prof-phone');
                if (el) el.textContent = val || 'Add phone number';
                patch = { phone_number: val };
            } else if (activeBusinessEditSection === 'location') {
                const val = (document.getElementById('bizEditLocation')?.value || '').trim();
                const el = document.getElementById('display-prof-location');
                if (el) el.textContent = val || 'Add business location';
                patch = { location: val };
            } else if (activeBusinessEditSection === 'region') {
                const val = (document.getElementById('bizEditRegion')?.value || '').trim();
                const el = document.getElementById('display-prof-region');
                if (el) el.textContent = val || 'Add service coverage region';
                patch = { area_of_region: val };
            } else if (activeBusinessEditSection === 'mail') {
                const val = (document.getElementById('bizEditMail')?.value || '').trim();
                const el = document.getElementById('display-prof-mail');
                if (el) el.textContent = val || 'Add business email';
                patch = { mail: val };
            } else if (activeBusinessEditSection === 'hours') {
                const weekday = (document.getElementById('bizEditHoursWeekday')?.value || '').trim() || '8:00 AM – 9:00 PM';
                const sunday = (document.getElementById('bizEditHoursSunday')?.value || '').trim() || '9:00 AM – 2:00 PM';
                renderWorkingHours(weekday, sunday);
                patch = { working_hours_weekday: weekday, working_hours_sunday: sunday };
            } else if (activeBusinessEditSection === 'listings') {
                const rows = Array.from(document.querySelectorAll('#bizListingRowsList .biz-listing-edit-row'));
                const listings = rows.map(r => {
                    const name = (r.querySelector('.listing-name')?.value || '').trim();
                    const url = (r.querySelector('.listing-url')?.value || '').trim() || '#';
                    if (!name) return null;
                    return { name, url };
                }).filter(Boolean);
                renderListings(listings);
                patch = { listings: readListingsFromDom() };
            } else if (activeBusinessEditSection === 'delivery') {
                const rows = Array.from(document.querySelectorAll('#bizDeliveryRowsList .biz-delivery-edit-row'));
                const places = rows.map(r => (r.querySelector('.delivery-name')?.value || '').trim()).filter(Boolean);
                renderDelivery(places);
                patch = { delivery_places: places };
            } else if (activeBusinessEditSection === 'social') {
                const inputs = Array.from(document.querySelectorAll('#bizSocialGrid .social-url-input'));
                const links = inputs.map(inp => {
                    const label = inp.dataset.label || 'Link';
                    const url = (inp.value || '').trim() || '#';
                    const meta = guessSocialMeta(label);
                    return {
                        label,
                        url,
                        bgClass: inp.dataset.bg || meta.bgClass,
                        iconClass: inp.dataset.icon || meta.iconClass
                    };
                });
                renderSocial(links);
                patch = { social_links: links };
            } else if (activeBusinessEditSection === 'reviews') {
                const rawScore = (document.getElementById('bizEditRatingScore')?.value || '').trim() || '4.8';
                const ratingScore = rawScore.includes('/') ? rawScore : `${rawScore} / 5`;
                const countNum = (document.getElementById('bizEditReviewCount')?.value || '0').trim();
                const reviewCountText = `Based on ${countNum || 0} verified reviews`;
                const rows = Array.from(document.querySelectorAll('#bizReviewsRowsList .biz-review-edit-row'));
                const reviews = rows.map(r => ({
                    reviewer: (r.querySelector('.rev-name')?.value || '').trim() || 'Reviewer',
                    date: (r.querySelector('.rev-date')?.value || '').trim() || 'Recently',
                    stars: Math.max(1, Math.min(5, parseInt(r.querySelector('.rev-stars')?.value || '5', 10) || 5)),
                    comment: (r.querySelector('.rev-comment')?.value || '').trim()
                })).filter(r => r.comment || r.reviewer);
                renderReviews(ratingScore, reviewCountText, reviews);
                patch = { rating_score: ratingScore, review_count_text: reviewCountText, reviews };
            } else if (activeBusinessEditSection === 'addStaff') {
                const name = (document.getElementById('bizEditStaffName')?.value || '').trim();
                const role = (document.getElementById('bizEditStaffRole')?.value || '').trim();
                const count = (document.getElementById('bizEditStaffCount')?.value || '1').trim() || '1';
                if (!name) throw new Error('Please enter a staff/role name.');
                const staff = readStaffFromDom();
                staff.push({ name, role: role || 'Staff', count });
                renderStaff(staff);
                patch = { staff_roles: staff };
            } else if (activeBusinessEditSection === 'editStaff' && activeStaffCard) {
                const name = (document.getElementById('bizEditStaffName')?.value || '').trim() || 'Staff';
                const role = (document.getElementById('bizEditStaffRole')?.value || '').trim() || 'Role';
                const count = (document.getElementById('bizEditStaffCount')?.value || '1').trim() || '1';
                const avatarEl = activeStaffCard.querySelector('.business-staff-avatar');
                const nameEl = activeStaffCard.querySelector('.business-staff-name');
                const roleEl = activeStaffCard.querySelector('.business-staff-role-title');
                const badgeEl = activeStaffCard.querySelector('.business-staff-count-badge');
                if (avatarEl) avatarEl.textContent = name.charAt(0).toUpperCase() || 'S';
                if (nameEl) nameEl.textContent = name;
                if (roleEl) roleEl.textContent = role;
                if (badgeEl) {
                    const iconClass = (parseInt(count, 10) || 1) > 1 ? 'fa-solid fa-users' : 'fa-solid fa-user';
                    badgeEl.innerHTML = `<i class="${iconClass}"></i> ${esc(count)}`;
                }
                patch = { staff_roles: readStaffFromDom() };
            }

            window.closeBusinessEditor();
            void persistBusinessPatch(patch).catch(err => {
                console.error('[Business Save Error]', err);
            });
        } catch (err) {
            showModalError(err instanceof Error ? err.message : 'Failed to save business changes.');
        } finally {
            if (saveBtn) {
                saveBtn.disabled = false;
                saveBtn.textContent = origLabel;
            }
        }
    };

    window.deleteBusinessStaffRole = async function (btn) {
        const card = btn ? btn.closest('.business-staff-role-card') : null;
        if (!card) return;
        card.remove();
        const staff = readStaffFromDom();
        renderStaff(staff);
        try {
            await persistBusinessPatch({ staff_roles: staff });
        } catch (err) {
            console.warn('Could not persist deleted staff role:', err);
        }
    };

    const origToggleUserPage = window.toggleUserPage;
    if (typeof origToggleUserPage === 'function') {
        window.toggleUserPage = function () {
            origToggleUserPage.apply(this, arguments);
            if (!businessProfileLoaded || activeView === 'user') {
                void window.loadBusinessProfileFromDatabase();
            }
        };
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            window.syncBusinessFeedHeader();
            void window.loadBusinessProfileFromDatabase();
        });
    } else {
        window.syncBusinessFeedHeader();
        void window.loadBusinessProfileFromDatabase();
    }
})();

        /* === BUILD NETWORK (AUTO-CHANNEL PER ACCOUNT) === */
        let networksDbSynced = false;
        let lastSyncedNetworkAccountKey = '';

        function normalizeNetworkHandle(raw) {
            const cleaned = String(raw || '').trim().replace(/^(?:♾️|♾|∞|@)+/u, '').replace(/\s+/g, '').toLowerCase();
            return cleaned ? '∞' + cleaned : '';
        }

        function getActiveAccountIdentity() {
            try {
                const parsed = JSON.parse(localStorage.getItem('userData') || 'null');
                if (parsed && parsed.profile && parsed.profile.id) {
                    return {
                        id: String(parsed.profile.id),
                        accountType: String(parsed.profile.account_type || 'personal').toLowerCase(),
                        username: normalizeNetworkHandle(parsed.profile.username || parsed.profile.display_name || '')
                    };
                }
            } catch {}
            return null;
        }

        function getCachedNetworks() {
            const identity = getActiveAccountIdentity();
            if (!identity) return [];
            try {
                const parsed = JSON.parse(localStorage.getItem('myNetworks') || '[]');
                if (!Array.isArray(parsed)) return [];
                return parsed.filter(n =>
                    n && (
                        (n.owner_id && String(n.owner_id) === identity.id && (!n.account_type || String(n.account_type).toLowerCase() === identity.accountType)) ||
                        (identity.username && normalizeNetworkHandle(n.username) === identity.username)
                    )
                );
            } catch {
                return [];
            }
        }

        function setCachedNetworks(list) {
            try {
                localStorage.setItem('myNetworks', JSON.stringify(Array.isArray(list) ? list : []));
            } catch {}
        }

        window.closeBuildNetworkPage = function () {};

        window.resetBuildNetworkSessionState = function () {
            networksDbSynced = false;
            lastSyncedNetworkAccountKey = '';
            try { localStorage.removeItem('myNetworks'); } catch {}
            if (typeof window.closeNetworkChatPage === 'function') window.closeNetworkChatPage();
        };

        window.onAccountSwitchedForNetwork = function () {
            networksDbSynced = false;
            lastSyncedNetworkAccountKey = '';
            try { localStorage.removeItem('myNetworks'); } catch {}
            if (typeof window.closeNetworkChatPage === 'function') window.closeNetworkChatPage();
            syncNetworksFromDatabase();
        };

        async function syncNetworksFromDatabase() {
            const identity = getActiveAccountIdentity();
            if (!identity) {
                networksDbSynced = false;
                lastSyncedNetworkAccountKey = '';
                setCachedNetworks([]);
                return [];
            }
            const accountKey = identity.id + ':' + identity.accountType;
            try {
                const qs = new URLSearchParams({
                    account_type: identity.accountType,
                    owner_id: identity.id
                });
                if (identity.username) {
                    qs.set('username', identity.username);
                }
                const res = await fetch('/api/networks?' + qs.toString(), { credentials: 'include', cache: 'no-store' });
                if (res.ok) {
                    const json = await res.json();
                    if (json && json.success && Array.isArray(json.data)) {
                        networksDbSynced = true;
                        lastSyncedNetworkAccountKey = accountKey;
                        setCachedNetworks(json.data);
                        return json.data;
                    }
                } else if (res.status === 401) {
                    networksDbSynced = false;
                    lastSyncedNetworkAccountKey = '';
                    setCachedNetworks([]);
                    return [];
                }
            } catch {}
            return getCachedNetworks();
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => { syncNetworksFromDatabase(); });
        } else {
            syncNetworksFromDatabase();
        }

        window.openBuildNetworkPage = async function () {
            let identity = getActiveAccountIdentity();
            if (!identity) {
                try {
                    const meRes = await fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' });
                    if (meRes.ok) {
                        const meJson = await meRes.json();
                        if (meJson?.success && meJson?.data?.profile?.id) {
                            try { localStorage.setItem('userData', JSON.stringify(meJson.data)); } catch {}
                            identity = getActiveAccountIdentity();
                        }
                    }
                } catch {}
            }

            if (!identity) {
                window.resetBuildNetworkSessionState();
                window.location.href = '/login?type=personal&register=true';
                return;
            }

            const accountKey = identity.id + ':' + identity.accountType;
            let networks = getCachedNetworks();
            if (!networksDbSynced || lastSyncedNetworkAccountKey !== accountKey || networks.length === 0 || !networks[0]?.image_url) {
                networks = await syncNetworksFromDatabase();
            }

            if (networks.length === 0) {
                try {
                    const displayLabel = (identity.username || 'My Network').replace(/^@+/, '') || 'My Network';
                    const createRes = await fetch('/api/networks', {
                        method: 'POST',
                        credentials: 'include',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            name: displayLabel,
                            username: identity.username || ('∞' + displayLabel.toLowerCase()),
                            description: 'Official channel for ' + displayLabel,
                            category: identity.accountType === 'business' ? 'Business' : (identity.accountType === 'creator' ? 'Jobs & Careers' : 'General'),
                            owner_id: identity.id,
                            account_type: identity.accountType
                        })
                    });
                    if (createRes.status === 401) {
                        window.location.href = '/login?type=' + encodeURIComponent(identity.accountType || 'personal') + '&register=true';
                        return;
                    }
                    const createJson = await createRes.json().catch(() => ({}));
                    if (createRes.ok && createJson?.success && createJson?.data) {
                        networks = [createJson.data];
                        setCachedNetworks(networks);
                        networksDbSynced = true;
                        lastSyncedNetworkAccountKey = accountKey;
                    }
                } catch {}
            }

            if (networks.length > 0) {
                await window.openNetworkChatPage(networks[0]);
            } else {
                const fallbackName = (identity.username || 'My Network').replace(/^@+/, '') || 'My Network';
                await window.openNetworkChatPage({
                    id: identity.id,
                    owner_id: identity.id,
                    account_type: identity.accountType,
                    name: fallbackName,
                    username: identity.username || ('∞' + fallbackName.toLowerCase()),
                    supporters_count: 0
                });
            }
        };

        document.addEventListener('click', (e) => {
            if (e.target && e.target.closest && e.target.closest('.fixed-footer .footer-item')) {
                if (typeof window.closeNetworkChatPage === 'function') {
                    window.closeNetworkChatPage();
                }
                if (typeof window.closeJoinNetworkPage === 'function') {
                    window.closeJoinNetworkPage();
                }
            }
        }, true);

        /* === NETWORK CHAT OVERLAY === */
        let activeNetworkChatId = null;
        let activeNetworkCanSend = true;

        function updateNetworkChatInputPermission(canSend) {
            activeNetworkCanSend = Boolean(canSend);
            const input = document.getElementById('ncMessageInput');
            const sendBtn = document.querySelector('#networkChatOverlay .nc-send-btn');
            if (input) {
                input.disabled = !activeNetworkCanSend;
                input.placeholder = activeNetworkCanSend
                    ? 'Type a message...'
                    : 'Support this network to send messages...';
                if (!activeNetworkCanSend) input.value = '';
            }
            if (sendBtn) {
                sendBtn.disabled = !activeNetworkCanSend;
                sendBtn.style.opacity = activeNetworkCanSend ? '' : '0.45';
                sendBtn.style.pointerEvents = activeNetworkCanSend ? '' : 'none';
            }
        }

        function isUuid(val) {
            return typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
        }

        function formatMessageTime(isoOrText) {
            if (!isoOrText) return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const d = new Date(isoOrText);
            if (!Number.isNaN(d.getTime())) {
                return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            }
            return String(isoOrText);
        }

        function getCurrentViewerUserId() {
            try {
                const cached = JSON.parse(localStorage.getItem('userData') || 'null');
                return cached?.profile?.id || null;
            } catch {
                return null;
            }
        }

        async function resolveCurrentViewerUserId() {
            const activeId = getActiveAccountIdentity()?.id || getCurrentViewerUserId();
            if (activeId) return activeId;
            try {
                const res = await fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' });
                if (res.ok) {
                    const json = await res.json();
                    if (json?.success && json?.data?.profile?.id) {
                        try { localStorage.setItem('userData', JSON.stringify(json.data)); } catch {}
                        return json.data.profile.id;
                    }
                } else if (res.status === 401) {
                    try { localStorage.removeItem('userData'); } catch {}
                    return null;
                }
            } catch {}
            return null;
        }

        function appendNetworkMessageToDom(chatBody, textVal, timeVal, isSent = true, senderUsername = '') {
            const messageDiv = document.createElement('div');
            messageDiv.className = 'nc-message ' + (isSent ? 'nc-sent' : 'nc-received');

            if (senderUsername) {
                const senderHeader = document.createElement('div');
                senderHeader.className = 'nc-msg-sender';
                senderHeader.textContent = senderUsername;
                messageDiv.appendChild(senderHeader);
            }

            const text = document.createElement('div');
            text.textContent = textVal;

            const time = document.createElement('div');
            time.className = 'nc-time';
            time.append(document.createTextNode(timeVal + (isSent ? ' ' : '')));

            if (isSent) {
                const ticks = document.createElement('span');
                ticks.className = 'nc-ticks';
                ticks.textContent = '✓';
                time.appendChild(ticks);
            }

            messageDiv.appendChild(text);
            messageDiv.appendChild(time);
            chatBody.appendChild(messageDiv);
        }

        window.openNetworkChatPage = async function (network, options) {
            const isFromJoinNetwork = Boolean(options && options.fromJoinNetwork);
            const overlay = document.getElementById('networkChatOverlay');
            const nameEl = document.getElementById('ncNetworkName');
            const imgEl = document.getElementById('ncProfileImg');
            const chatBody = document.getElementById('ncChatBody');
            if (!overlay || !chatBody) return;

            activeNetworkChatId = network?.id || 'default';
            if (nameEl) nameEl.textContent = network?.name || 'NETWORK NAME';
            const subEl = document.getElementById('ncNetworkSub');
            if (subEl) {
                const count = Number(network?.supporters_count ?? 0);
                subEl.textContent = '● ' + count + ' ' + (count === 1 ? 'supporter' : 'supporters');
            }
            const imgSrc = (network?.image_url || network?.image || '').trim();
            if (imgEl) {
                imgEl.src = imgSrc || 'https://cdn-icons-png.flaticon.com/512/149/149071.png';
            }

            chatBody.innerHTML = '<div class="nc-date-label">TODAY</div>';
            if (!isUuid(String(activeNetworkChatId))) {
                const initialUserId = getCurrentViewerUserId();
                try {
                    const saved = JSON.parse(localStorage.getItem('myNetworkMessages_' + activeNetworkChatId) || '[]');
                    if (Array.isArray(saved)) {
                        saved.forEach(m => {
                            const isSent = m.sender_id
                                ? Boolean(initialUserId && String(m.sender_id) === String(initialUserId))
                                : false;
                            appendNetworkMessageToDom(chatBody, m.text, m.time, isSent, m.sender_username || '');
                        });
                    }
                } catch {}
            }

            const footer = document.querySelector('.fixed-footer');
            if (footer) footer.style.display = 'flex';
            overlay.dataset.source = isFromJoinNetwork ? 'join-network' : 'build-network';
            const headerActions = overlay.querySelector('.nc-header-actions');
            if (headerActions) {
                headerActions.style.display = isFromJoinNetwork ? 'none' : '';
            }
            const activeIdForPerm = getActiveAccountIdentity();
            const isNetworkOwner = Boolean(
                !isFromJoinNetwork ||
                (activeIdForPerm && network && (
                    (network.owner_id && String(network.owner_id) === activeIdForPerm.id && (!network.account_type || String(network.account_type).toLowerCase() === activeIdForPerm.accountType)) ||
                    (activeIdForPerm.username && normalizeNetworkHandle(network.username) === activeIdForPerm.username)
                ))
            );
            updateNetworkChatInputPermission(isNetworkOwner || Boolean(network?.is_supported));

            window.closeNetworkAccountSwitcher();
            overlay.style.display = 'flex';
            chatBody.scrollTop = chatBody.scrollHeight;

            if (isUuid(String(activeNetworkChatId))) {
                const currentUserId = await resolveCurrentViewerUserId();
                try {
                    const netUrl = '/api/networks?all=true' + (currentUserId ? ('&viewer_id=' + encodeURIComponent(currentUserId)) : '');
                    const netRes = await fetch(netUrl, { credentials: 'include', cache: 'no-store' });
                    if (netRes.ok) {
                        const netJson = await netRes.json();
                        const matched = (netJson?.data || []).find(n => String(n.id) === String(activeNetworkChatId));
                        if (matched) {
                            if (subEl) {
                                const liveCount = Number(matched.supporters_count ?? 0);
                                subEl.textContent = '● ' + liveCount + ' ' + (liveCount === 1 ? 'supporter' : 'supporters');
                            }
                            const matchedOwner = Boolean(
                                activeIdForPerm && (
                                    (matched.owner_id && String(matched.owner_id) === activeIdForPerm.id && (!matched.account_type || String(matched.account_type).toLowerCase() === activeIdForPerm.accountType)) ||
                                    (activeIdForPerm.username && normalizeNetworkHandle(matched.username) === activeIdForPerm.username)
                                )
                            );
                            updateNetworkChatInputPermission(matchedOwner || Boolean(matched.is_supported));
                        }
                    }
                } catch {}
                try {
                    const msgUrl = '/api/networks/' + encodeURIComponent(activeNetworkChatId) + '/messages' + (currentUserId ? ('?viewer_id=' + encodeURIComponent(currentUserId)) : '');
                    const res = await fetch(msgUrl, {
                        credentials: 'include',
                        cache: 'no-store'
                    });
                    if (res.ok) {
                        const json = await res.json();
                        if (json && json.success && Array.isArray(json.data)) {
                            chatBody.innerHTML = '<div class="nc-date-label">TODAY</div>';
                            const formatted = json.data.map(m => ({
                                text: m.content,
                                time: formatMessageTime(m.created_at),
                                sender_id: m.sender_id || null,
                                sender_username: m.sender_username || ''
                            }));
                            formatted.forEach(m => {
                                const isSent = Boolean(currentUserId && m.sender_id && String(m.sender_id) === String(currentUserId));
                                appendNetworkMessageToDom(chatBody, m.text, m.time, isSent, m.sender_username || '');
                            });
                            try {
                                localStorage.setItem('myNetworkMessages_' + activeNetworkChatId, JSON.stringify(formatted));
                            } catch {}
                            chatBody.scrollTop = chatBody.scrollHeight;
                        }
                    }
                } catch {}
            }
        };

        window.closeNetworkAccountSwitcher = function () {
            const bar = document.getElementById('ncAccountSwitcherBar');
            const header = document.getElementById('ncChatHeader');
            if (bar) {
                bar.style.display = 'none';
                bar.innerHTML = '';
            }
            if (header) header.style.display = 'flex';
        };

        window.openNetworkAccountSwitcher = function () {
            const overlay = document.getElementById('networkChatOverlay');
            if (overlay && overlay.dataset.source === 'join-network') return;
            const bar = document.getElementById('ncAccountSwitcherBar');
            const header = document.getElementById('ncChatHeader');
            if (!bar) return;

            const currentType = getActiveAccountIdentity()?.accountType || 'personal';
            const otherOptions = currentType === 'business'
                ? [
                    { type: 'personal', label: 'User', icon: 'fa-solid fa-user' },
                    { type: 'creator', label: 'Work', icon: 'fa-solid fa-briefcase' }
                ]
                : currentType === 'creator'
                    ? [
                        { type: 'personal', label: 'User', icon: 'fa-solid fa-user' },
                        { type: 'business', label: 'Business', icon: 'fa-solid fa-building' }
                    ]
                    : [
                        { type: 'business', label: 'Business', icon: 'fa-solid fa-building' },
                        { type: 'creator', label: 'Work', icon: 'fa-solid fa-briefcase' }
                    ];

            const btnStyle = 'background:rgba(0,240,255,0.08); border:1px solid rgba(0,240,255,0.35); border-radius:10px; padding:8px 4px; color:#fff; cursor:pointer; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:4px; font-size:0.72rem; font-weight:700; text-transform:uppercase;';
            const signOutStyle = 'background:rgba(244,63,94,0.12); border:1px solid rgba(244,63,94,0.45); border-radius:10px; padding:8px 4px; color:#fda4af; cursor:pointer; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:4px; font-size:0.72rem; font-weight:700; text-transform:uppercase;';
            const closeStyle = 'background:rgba(255,255,255,0.08); border:1px solid rgba(255,255,255,0.25); border-radius:10px; padding:8px 4px; color:#fff; cursor:pointer; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:4px; font-size:0.72rem; font-weight:700;';

            bar.innerHTML = `
                <button type="button" onclick="window.handleNetworkAccountSignOut('${currentType}')" style="${signOutStyle}" title="Sign Out">
                    <i class="fa-solid fa-right-from-bracket" style="font-size:1rem;"></i>
                    <span>Sign Out</span>
                </button>
                <button type="button" onclick="window.handleNetworkAccountSwitchOrSignIn('${otherOptions[0].type}')" style="${btnStyle}" title="Sign in as ${otherOptions[0].label}">
                    <i class="${otherOptions[0].icon}" style="font-size:1rem; color:#00f0ff;"></i>
                    <span>${otherOptions[0].label}</span>
                </button>
                <button type="button" onclick="window.handleNetworkAccountSwitchOrSignIn('${otherOptions[1].type}')" style="${btnStyle}" title="Sign in as ${otherOptions[1].label}">
                    <i class="${otherOptions[1].icon}" style="font-size:1rem; color:#00f0ff;"></i>
                    <span>${otherOptions[1].label}</span>
                </button>
                <button type="button" onclick="window.closeNetworkAccountSwitcher()" style="${closeStyle}" aria-label="Close" title="Close">
                    <i class="fa-solid fa-xmark" style="font-size:1.05rem;"></i>
                </button>
            `;
            if (header) header.style.display = 'none';
            bar.style.display = 'grid';
        };

        window.handleNetworkAccountSwitchOrSignIn = async function (targetType) {
            window.closeNetworkAccountSwitcher();
            let sessions = {};
            try {
                sessions = JSON.parse(localStorage.getItem('infinityAccountSessions') || '{}') || {};
            } catch {}
            if (sessions[targetType] && sessions[targetType].profile) {
                try {
                    localStorage.setItem('userData', JSON.stringify(sessions[targetType]));
                } catch {}
                if (typeof window.applyLoggedInState === 'function') {
                    window.applyLoggedInState(sessions[targetType]);
                } else {
                    window.onAccountSwitchedForNetwork();
                }
                await window.openBuildNetworkPage();
                return;
            }
            window.location.href = '/login?type=' + encodeURIComponent(targetType) + '&register=true';
        };

        window.handleNetworkAccountSignOut = async function (currentType) {
            window.closeNetworkAccountSwitcher();
            let sessions = {};
            let stack = [];
            try {
                sessions = JSON.parse(localStorage.getItem('infinityAccountSessions') || '{}') || {};
            } catch {}
            try {
                stack = JSON.parse(localStorage.getItem('infinityAccountStack') || '[]') || [];
                if (!Array.isArray(stack)) stack = [];
            } catch {}

            delete sessions[currentType];
            stack = stack.filter(t => t !== currentType);
            try {
                localStorage.setItem('infinityAccountSessions', JSON.stringify(sessions));
                localStorage.setItem('infinityAccountStack', JSON.stringify(stack));
            } catch {}

            const prevType = stack[stack.length - 1];
            if (prevType && sessions[prevType] && sessions[prevType].profile) {
                try {
                    localStorage.setItem('userData', JSON.stringify(sessions[prevType]));
                } catch {}
                if (typeof window.applyLoggedInState === 'function') {
                    window.applyLoggedInState(sessions[prevType]);
                } else {
                    window.onAccountSwitchedForNetwork();
                }
                await window.openBuildNetworkPage();
                return;
            }

            try {
                await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
            } catch {}
            try {
                localStorage.removeItem('userData');
                localStorage.removeItem('infinityAccountSessions');
                localStorage.removeItem('infinityAccountStack');
                localStorage.removeItem('myNetworks');
            } catch {}
            if (typeof window.applyLoggedOutState === 'function') {
                window.applyLoggedOutState();
            } else {
                window.resetBuildNetworkSessionState();
            }
            window.location.href = '/login?type=' + encodeURIComponent(currentType || 'personal') + '&register=true';
        };

        window.closeNetworkRecipientMenu = function () {
            const menu = document.getElementById('ncRecipientMenu');
            if (menu) {
                menu.style.display = 'none';
                menu.innerHTML = '';
            }
        };

        window.closeNetworkChatPage = function () {
            window.closeNetworkAccountSwitcher();
            window.closeNetworkRecipientMenu();
            const overlay = document.getElementById('networkChatOverlay');
            if (overlay) overlay.style.display = 'none';
        };

        window.sendNetworkMessage = async function () {
            if (!activeNetworkCanSend) {
                window.closeNetworkRecipientMenu();
                return;
            }
            const input = document.getElementById('ncMessageInput');
            const menu = document.getElementById('ncRecipientMenu');
            if (!input || !menu) return;
            const message = input.value.trim();
            if (!message) return;

            menu.style.display = 'flex';
            menu.innerHTML = '<div class="nc-recipient-header"><span>Send to...</span><button type="button" class="nc-recipient-close" onclick="window.closeNetworkRecipientMenu()">✕</button></div><div style="font-size:0.8rem;color:#9aa0a6;padding:6px 0;">Loading supporters...</div>';

            let supporters = [];
            if (isUuid(String(activeNetworkChatId))) {
                try {
                    const res = await fetch('/api/networks/' + encodeURIComponent(activeNetworkChatId) + '/support', {
                        credentials: 'include',
                        cache: 'no-store'
                    });
                    if (res.ok) {
                        const json = await res.json();
                        if (json && json.success && Array.isArray(json.data)) {
                            supporters = json.data;
                        }
                    }
                } catch {}
            }

            menu.replaceChildren();

            const header = document.createElement('div');
            header.className = 'nc-recipient-header';
            const titleSpan = document.createElement('span');
            titleSpan.textContent = 'Select recipients';
            const closeBtn = document.createElement('button');
            closeBtn.type = 'button';
            closeBtn.className = 'nc-recipient-close';
            closeBtn.textContent = '✕';
            closeBtn.onclick = window.closeNetworkRecipientMenu;
            header.append(titleSpan, closeBtn);
            menu.appendChild(header);

            const list = document.createElement('div');
            list.className = 'nc-recipient-list';

            const everyoneLabel = document.createElement('label');
            everyoneLabel.className = 'nc-recipient-item';
            const everyoneSpan = document.createElement('span');
            everyoneSpan.textContent = 'Everyone';
            everyoneSpan.style.fontWeight = '700';
            const everyoneCb = document.createElement('input');
            everyoneCb.type = 'checkbox';
            everyoneCb.checked = true;
            everyoneCb.value = 'everyone';
            everyoneLabel.append(everyoneSpan, everyoneCb);
            list.appendChild(everyoneLabel);

            const individualCheckboxes = [];
            supporters.forEach(s => {
                const row = document.createElement('label');
                row.className = 'nc-recipient-item';
                const nameSpan = document.createElement('span');
                nameSpan.textContent = s.username || s.display_name || 'Supporter';
                const cb = document.createElement('input');
                cb.type = 'checkbox';
                cb.value = s.user_id;
                cb.checked = false;
                cb.addEventListener('change', () => {
                    if (cb.checked) {
                        everyoneCb.checked = false;
                    } else if (!individualCheckboxes.some(x => x.checked)) {
                        everyoneCb.checked = true;
                    }
                    updateSendBtnLabel();
                });
                individualCheckboxes.push(cb);
                row.append(nameSpan, cb);
                list.appendChild(row);
            });

            if (supporters.length === 0) {
                const emptyNote = document.createElement('div');
                emptyNote.style.cssText = 'font-size:0.78rem;color:#8696a0;padding:4px 2px;';
                emptyNote.textContent = 'No supporters yet.';
                list.appendChild(emptyNote);
            }

            everyoneCb.addEventListener('change', () => {
                if (everyoneCb.checked) {
                    individualCheckboxes.forEach(cb => { cb.checked = false; });
                } else if (!individualCheckboxes.some(x => x.checked)) {
                    everyoneCb.checked = true;
                }
                updateSendBtnLabel();
            });

            menu.appendChild(list);

            const confirmBtn = document.createElement('button');
            confirmBtn.type = 'button';
            confirmBtn.className = 'nc-recipient-send-btn';
            const updateSendBtnLabel = () => {
                if (everyoneCb.checked) {
                    confirmBtn.textContent = 'Send to Everyone';
                } else {
                    const count = individualCheckboxes.filter(x => x.checked).length;
                    confirmBtn.textContent = `Send to ${count} selected`;
                }
            };
            updateSendBtnLabel();

            confirmBtn.addEventListener('click', () => {
                const selectedIds = everyoneCb.checked
                    ? null
                    : individualCheckboxes.filter(x => x.checked).map(x => x.value);
                window.closeNetworkRecipientMenu();
                void window.confirmSendNetworkMessage(selectedIds);
            });

            menu.appendChild(confirmBtn);
        };

        window.confirmSendNetworkMessage = async function (recipientIds) {
            if (!activeNetworkCanSend) return;
            const chatBody = document.getElementById('ncChatBody');
            const input = document.getElementById('ncMessageInput');
            if (!chatBody || !input) return;
            const message = input.value.trim();
            if (!message) return;

            const currentUserId = getCurrentViewerUserId();
            const senderUsername = getActiveAccountIdentity()?.username || '';
            const timeVal = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            appendNetworkMessageToDom(chatBody, message, timeVal, true, senderUsername);

            try {
                const key = 'myNetworkMessages_' + (activeNetworkChatId || 'default');
                const saved = JSON.parse(localStorage.getItem(key) || '[]');
                if (Array.isArray(saved)) {
                    saved.push({ text: message, time: timeVal, sender_id: currentUserId, sender_username: senderUsername });
                    localStorage.setItem(key, JSON.stringify(saved));
                }
            } catch {}

            input.value = '';
            chatBody.scrollTop = chatBody.scrollHeight;

            if (isUuid(String(activeNetworkChatId))) {
                try {
                    const res = await fetch('/api/networks/' + encodeURIComponent(activeNetworkChatId) + '/messages', {
                        method: 'POST',
                        credentials: 'include',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            content: message,
                            sender_id: currentUserId || undefined,
                            recipient_ids: Array.isArray(recipientIds) && recipientIds.length > 0 ? recipientIds : null
                        })
                    });
                    if (res.status === 401) {
                        window.location.href = '/login?type=personal&register=true';
                    }
                } catch {}
            }
        };


        /* === JOIN NETWORK OVERLAY === */
        window.closeJoinNetworkPage = function () {
            const overlay = document.getElementById('joinNetworkOverlay');
            if (overlay) overlay.style.display = 'none';
        };

        
        // ── JOIN NETWORK SEARCH BAR & FILTER ──
        let joinNetworkSearchQuery = '';
        let joinNetworkFilterType = 'all';

        window.applyJoinNetworkFilters = function () {
            const listEl = document.getElementById('jnChatList');
            const countEl = document.getElementById('jnTotalAccountsCount');
            if (!listEl) return;

            const q = String(joinNetworkSearchQuery || '')
                .replace(/^(?:♾️|♾|∞|@)+/u, '')
                .trim()
                .toLowerCase();
            const fType = String(joinNetworkFilterType || 'all').toLowerCase();

            const items = Array.from(listEl.querySelectorAll('.jn-chat-item'));
            let visibleCount = 0;
            let countableTotal = 0;
            let countableVisible = 0;

            items.forEach(item => {
                const name = String(item.dataset.jnName || '').toLowerCase();
                const handle = String(item.dataset.jnHandle || '').toLowerCase();
                const bio = String(item.dataset.jnBio || '').toLowerCase();
                const accType = String(item.dataset.jnAccountType || 'personal').toLowerCase();
                const isCompanySeed = item.dataset.jnIsSeed === 'true' || accType === 'company';

                const matchesType =
                    fType === 'all' ||
                    accType === fType ||
                    (fType === 'creator' && (accType === 'worker' || accType === 'work' || accType === 'creator')) ||
                    (fType === 'personal' && (accType === 'user' || accType === 'personal' || accType === 'general'));

                const matchesQuery = !q || name.includes(q) || handle.includes(q) || bio.includes(q);
                const show = matchesType && matchesQuery;
                item.style.display = show ? '' : 'none';
                if (show) visibleCount += 1;
                if (!isCompanySeed) {
                    countableTotal += 1;
                    if (show) countableVisible += 1;
                }
            });

            let emptyEl = document.getElementById('jnSearchEmptyState');
            if (items.length > 0 && visibleCount === 0) {
                if (!emptyEl) {
                    emptyEl = document.createElement('div');
                    emptyEl.id = 'jnSearchEmptyState';
                    emptyEl.className = 'jn-empty-state';
                    emptyEl.textContent = 'No matching accounts.';
                    listEl.appendChild(emptyEl);
                }
                emptyEl.style.display = '';
            } else if (emptyEl) {
                emptyEl.style.display = 'none';
            }

            if (countEl && items.length > 0) {
                const isFiltered = Boolean(q || fType !== 'all');
                countEl.textContent = isFiltered
                    ? (countableVisible + ' / ' + countableTotal + ' Accounts')
                    : (countableTotal + ' Accounts');
            }
        };

        window.handleJoinNetworkSearch = function (val) {
            joinNetworkSearchQuery = String(val || '');
            window.applyJoinNetworkFilters();
        };

        window.toggleJoinNetworkFilterDropdown = function (ev) {
            if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
            const dd = document.getElementById('joinNetworkFilterDropdown');
            if (!dd) return;
            dd.style.display = (dd.style.display === 'none' || !dd.style.display) ? 'flex' : 'none';
        };

        window.selectJoinNetworkFilterType = function (type, btn) {
            joinNetworkFilterType = String(type || 'all').toLowerCase();
            document.querySelectorAll('#joinNetworkFilterDropdown .header-filter-option').forEach(opt => {
                opt.classList.toggle('active', opt === btn);
            });
            const dd = document.getElementById('joinNetworkFilterDropdown');
            if (dd) dd.style.display = 'none';
            window.applyJoinNetworkFilters();
        };

        document.addEventListener('click', function (ev) {
            const dd = document.getElementById('joinNetworkFilterDropdown');
            if (!dd || dd.style.display === 'none') return;
            if (!ev.target || !ev.target.closest || !ev.target.closest('#joinNetworkSearchCombo')) {
                dd.style.display = 'none';
            }
        });

        window.openJoinNetworkPage = async function () {
            const overlay = document.getElementById('joinNetworkOverlay');
            const listEl = document.getElementById('jnChatList');
            if (!overlay || !listEl) return;

            const footer = document.querySelector('.fixed-footer');
            if (footer) footer.style.display = 'flex';
            overlay.style.display = 'block';
            overlay.scrollTop = 0;

            const _jnCntInit = document.getElementById('jnTotalAccountsCount');
            if (_jnCntInit) _jnCntInit.textContent = '...';
            listEl.innerHTML = '<div class="jn-empty-state">Loading networks...</div>';
            joinNetworkSearchQuery = '';
            joinNetworkFilterType = 'all';
            const _jnSearchEl = document.getElementById('joinNetworkSearchInput');
            if (_jnSearchEl) _jnSearchEl.value = '';
            const _jnDd = document.getElementById('joinNetworkFilterDropdown');
            if (_jnDd) {
                _jnDd.style.display = 'none';
                _jnDd.querySelectorAll('.header-filter-option').forEach(opt => opt.classList.toggle('active', opt.dataset.jnFilter === 'all'));
            }

            const activeIdentity = getActiveAccountIdentity();
            let networks = [];
            try {
                const joinUrl = '/api/networks?all=true' + (activeIdentity?.id ? ('&viewer_id=' + encodeURIComponent(activeIdentity.id)) : '');
                const res = await fetch(joinUrl, {
                    credentials: 'include',
                    cache: 'no-store'
                });
                if (res.ok) {
                    const json = await res.json();
                    if (json && json.success && Array.isArray(json.data)) {
                        networks = json.data;
                    }
                }
            } catch {}

            if (networks.length === 0) {
                const cached = getCachedNetworks();
                if (cached.length > 0) networks = cached;
            }
            if (activeIdentity) {
                networks = networks.filter(n => {
                    if (!n) return false;
                    const sameOwnerAndType = Boolean(
                        n.owner_id &&
                        String(n.owner_id) === activeIdentity.id &&
                        String(n.account_type || 'personal').toLowerCase() === activeIdentity.accountType
                    );
                    const sameUsername = Boolean(
                        activeIdentity.username &&
                        normalizeNetworkHandle(n.username) === activeIdentity.username
                    );
                    return !(sameOwnerAndType || sameUsername);
                });
            }

            const nonSeedNetworksCount = networks.filter(n => {
                if (!n) return false;
                const at = String(n.account_type || 'personal').toLowerCase();
                return !(n.is_company_seed === true || at === 'company');
            }).length;
            const countEl = document.getElementById('jnTotalAccountsCount');
            if (countEl) {
                countEl.textContent = nonSeedNetworksCount + ' Accounts';
            }

            if (networks.length === 0) {
                listEl.innerHTML = '<div class="jn-empty-state">No networks built yet.</div>';
                return;
            }

            listEl.replaceChildren();
            networks.forEach(network => {
                const item = document.createElement('div');
                item.className = 'jn-chat-item';
                const _jnRawName = String(network.name || String(network.description || '').replace(/^Official channel for\s+/i, '').trim() || network.username || 'Network').trim();
                const _jnRawHandle = String(network.username || '').replace(/^(?:♾️|♾|∞|@)+/u, '').trim();
                const _jnRawBio = String(network.bio || (String(network.description || '').replace(/^Official channel for\s+/i, '').trim() !== _jnRawName ? String(network.description || '').replace(/^Official channel for\s+/i, '').trim() : '') || '').replace(/\s+/g, ' ').trim();
                const _jnAccType = String(network.account_type || 'personal').toLowerCase();
                const _jnIsSeed = network.is_company_seed === true || _jnAccType === 'company';
                item.dataset.jnName = _jnRawName;
                item.dataset.jnHandle = _jnRawHandle;
                item.dataset.jnBio = _jnRawBio;
                item.dataset.jnAccountType = _jnAccType;
                item.dataset.jnIsSeed = _jnIsSeed ? 'true' : 'false';
                item.addEventListener('click', () => {
                    window.openNetworkChatPage(network, { fromJoinNetwork: true });
                });

                const avatar = document.createElement('img');
                avatar.className = 'jn-avatar';
                avatar.style.cursor = 'pointer';
                const imgSrc = (network.image_url || network.image || '').trim();
                avatar.src = imgSrc || 'https://cdn-icons-png.flaticon.com/512/149/149071.png';
                avatar.alt = network.name || network.username || 'Network';
                avatar.onerror = function () {
                    this.src = 'https://cdn-icons-png.flaticon.com/512/149/149071.png';
                };
                avatar.addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    if (typeof window.openProfileFromAccountEntity === 'function') {
                        window.openProfileFromAccountEntity(network);
                    }
                });

                const info = document.createElement('div');
                info.className = 'jn-chat-info';

                const header = document.createElement('div');
                header.className = 'jn-chat-header';

                const cleanedDescName = String(network.description || '').replace(/^Official channel for\s+/i, '').trim();
                const accountName = String(network.name || cleanedDescName || network.username || 'Network').trim();
                const rawHandle = String(network.username || '').trim();
                const displayHandle = rawHandle ? (rawHandle.startsWith('∞') ? rawHandle : '∞' + rawHandle.replace(/^(?:♾️|♾|∞|@)+/u, '')) : '';

                const nameDiv = document.createElement('div');
                nameDiv.className = 'jn-chat-name';
                nameDiv.textContent = accountName;

                const supportBtn = document.createElement('button');
                supportBtn.type = 'button';
                supportBtn.className = 'jn-support-btn' + (network.is_supported ? ' supported' : '');
                supportBtn.textContent = network.is_supported ? 'Supporting...' : '+ SUPPORT';
                supportBtn.addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    window.toggleNetworkSupport(network, supportBtn);
                });

                header.appendChild(nameDiv);
                header.appendChild(supportBtn);

                const preview = document.createElement('div');
                preview.className = 'jn-chat-preview';
                const span = document.createElement('span');
                span.textContent = _jnRawBio;
                preview.appendChild(span);

                info.appendChild(header);
                info.appendChild(preview);

                item.appendChild(avatar);
                item.appendChild(info);
                listEl.appendChild(item);
            });
        };

        window.__pendingOwnAccountEntity = null;
        window.__pendingOwnAccountViewFn = null;
        window.__skipOwnAccountPromptOnce = false;

        window.__isSameSignedInAccount = function (ownerId, rawUsername) {
            const ownProf = (typeof window.getSignedInOwnProfile === 'function') ? window.getSignedInOwnProfile() : {};
            const viewerId = String(ownProf.id || '').trim();
            const viewerUsername = String(ownProf.username || '').replace(/^(?:♾️|♾|∞|@)+/gu, '').trim().toLowerCase();
            const targetId = String(ownerId || '').trim();
            const targetUsername = String(rawUsername || '').replace(/^(?:♾️|♾|∞|@)+/gu, '').trim().toLowerCase();
            return Boolean(
                (viewerId && targetId && viewerId === targetId) ||
                (viewerUsername && targetUsername && viewerUsername === targetUsername)
            );
        };

        window.__maybePromptOwnAccount = function (ownerId, rawUsername, viewFn) {
            if (window.__skipOwnAccountPromptOnce) {
                return false;
            }
            if (!window.__isSameSignedInAccount(ownerId, rawUsername)) {
                return false;
            }
            const modal = document.getElementById('ownAccountActionModal');
            if (!modal) return false;
            window.__pendingOwnAccountViewFn = (typeof viewFn === 'function') ? viewFn : null;
            modal.style.display = 'flex';
            return true;
        };

        window.closeOwnAccountActionModal = function () {
            const modal = document.getElementById('ownAccountActionModal');
            if (modal) modal.style.display = 'none';
            window.__pendingOwnAccountEntity = null;
            window.__pendingOwnAccountViewFn = null;
        };
        window.confirmOwnAccountView = function () {
            const fn = window.__pendingOwnAccountViewFn;
            const entity = window.__pendingOwnAccountEntity;
            window.closeOwnAccountActionModal();
            window.__skipOwnAccountPromptOnce = true;
            try {
                if (typeof fn === 'function') {
                    fn();
                } else if (entity) {
                    window.openProfileFromAccountEntity(entity, { forceView: true });
                }
            } finally {
                window.__skipOwnAccountPromptOnce = false;
            }
        };
        window.confirmOwnAccountEdit = function () {
            window.closeOwnAccountActionModal();
            if (typeof window.openMyProfileFromMenu === 'function') {
                window.openMyProfileFromMenu();
            } else if (typeof openUserMenuOverlay === 'function') {
                openUserMenuOverlay();
            } else if (typeof toggleUserPage === 'function') {
                toggleUserPage();
            }
        };

        window.openProfileFromAccountEntity = function (entity, options) {
            if (!entity) return;
            const ownerId = String(entity.owner_id || entity.user_id || entity.id || '').trim();
            const rawUsername = String(entity.username || '').replace(/^(?:♾️|♾|∞|@)+/gu, '').trim();
            const displayName = String(entity.display_name || entity.name || rawUsername || 'User').trim();
            const forceView = Boolean(options && options.forceView);

            // Check if the tapped account is the currently signed-in account
            if (!forceView && window.__maybePromptOwnAccount(ownerId, rawUsername, () => window.openProfileFromAccountEntity(entity, { forceView: true }))) {
                return;
            }

            if (rawUsername && typeof window.setInfinityProfileUrl === 'function') window.setInfinityProfileUrl(rawUsername);
            const avatarUrl = String(entity.avatar_url || entity.image_url || entity.image || '').trim();
            const accountType = String(entity.account_type || 'personal').toLowerCase().trim();

            if (accountType === 'creator' && ownerId && typeof window.openReadOnlyWorkerProfile === 'function') {
                window.openReadOnlyWorkerProfile(ownerId, { displayName, username: rawUsername, avatarUrl });
                return;
            }
            if (accountType === 'student' && ownerId && typeof window.openReadOnlyStudentProfile === 'function') {
                window.openReadOnlyStudentProfile(ownerId, {
                    displayName,
                    handleLabel: rawUsername ? ('∞' + rawUsername) : '∞student',
                    avatarUrl
                });
                return;
            }
            if (typeof window.openAuthorProfileFromPost === 'function') {
                const synth = document.createElement('div');
                if (ownerId) synth.dataset.authorId = ownerId;
                if (rawUsername) synth.dataset.authorUsername = rawUsername.toLowerCase();
                if (avatarUrl) synth.dataset.authorAvatar = avatarUrl;
                synth.dataset.authorAccountType = accountType;
                synth.innerHTML = `<div class="post-author-info"><h4>${escapeHtml(displayName)} <span>${rawUsername ? '∞' + escapeHtml(rawUsername) : ''}</span></h4></div>`;
                window.openAuthorProfileFromPost(synth);
            }
        };

        window.toggleNetworkSupport = async function (network, btn) {
            if (!network || !network.id) return;
            const prevSupported = Boolean(network.is_supported);
            const optimisticSupported = !prevSupported;
            if (btn) {
                btn.disabled = true;
                btn.classList.toggle('supported', optimisticSupported);
                btn.textContent = optimisticSupported ? 'Supporting...' : '+ SUPPORT';
            }
            try {
                const activeUid = getActiveAccountIdentity()?.id || getCurrentViewerUserId();
                const res = await fetch('/api/networks/' + encodeURIComponent(network.id) + '/support', {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ user_id: activeUid || undefined })
                });
                if (res.status === 401) {
                    if (btn) {
                        btn.classList.toggle('supported', prevSupported);
                        btn.textContent = prevSupported ? 'Supporting...' : '+ SUPPORT';
                    }
                    window.location.href = '/login?type=personal&register=true';
                    return;
                }
                const json = await res.json().catch(() => ({}));
                if (!res.ok || !json?.success || !json?.data) {
                    if (btn) {
                        btn.classList.toggle('supported', prevSupported);
                        btn.textContent = prevSupported ? 'Supporting...' : '+ SUPPORT';
                    }
                    return;
                }

                const supported = Boolean(json.data.supported);
                const count = Number(json.data.supporters_count ?? 0);
                network.is_supported = supported;
                network.supporters_count = count;

                if (btn) {
                    btn.classList.toggle('supported', supported);
                    btn.textContent = supported ? 'Supporting...' : '+ SUPPORT';
                }
                if (typeof syncTargetSupportsFromDatabase === 'function') {
                    void syncTargetSupportsFromDatabase();
                }

                const cached = getCachedNetworks().map(item =>
                    item && item.id === network.id ? { ...item, supporters_count: count, is_supported: supported } : item
                );
                setCachedNetworks(cached);

                if (String(activeNetworkChatId) === String(network.id)) {
                    const subEl = document.getElementById('ncNetworkSub');
                    if (subEl) {
                        subEl.textContent = '● ' + count + ' ' + (count === 1 ? 'supporter' : 'supporters');
                    }
                    updateNetworkChatInputPermission(supported);
                }
            } catch {
                if (btn) {
                    btn.classList.toggle('supported', prevSupported);
                    btn.textContent = prevSupported ? 'Supporting...' : '+ SUPPORT';
                }
            } finally {
                if (btn) btn.disabled = false;
            }
        };


        /* === PRIVATE TEAMS (BUILD TEAMS / JOIN TEAMS / TEAM CHAT) === */
        let activeTeamChat = null;
        let cachedOwnedTeams = [];
        let selectedTeamMembers = new Map();
        let memberSearchTimer = null;

        function setTeamStatusMsg(text, isError) {
            const el = document.getElementById('btStatusMsg');
            if (!el) return;
            if (!text) {
                el.style.display = 'none';
                el.textContent = '';
                return;
            }
            el.style.display = 'block';
            el.style.color = isError ? '#ff6b6b' : '#25d366';
            el.textContent = text;
        }

        async function fetchMyTeams() {
            const identity = getActiveAccountIdentity();
            if (!identity || !identity.id) return [];
            try {
                const res = await fetch('/api/teams?viewer_id=' + encodeURIComponent(identity.id), {
                    credentials: 'include',
                    cache: 'no-store'
                });
                const json = await res.json();
                if (res.ok && json && json.success && Array.isArray(json.data)) {
                    return json.data;
                }
            } catch {}
            return [];
        }

        function renderMyCreatedTeams(teams) {
            const listEl = document.getElementById('btMyTeamsList');
            if (!listEl) return;
            if (!teams || teams.length === 0) {
                listEl.innerHTML = '<div style="color:#888; font-size:13px; padding:12px 0;">No connections yet. Tap + at the top right to build a connection</div>';
                return;
            }
            listEl.innerHTML = '';
            teams.forEach(team => {
                const card = document.createElement('div');
                card.className = 'jn-chat-item';
                card.style.cssText = 'background:#191c1f; border:1px solid #2a2f33; border-radius:10px; padding:12px;';
                card.innerHTML =
                    '<img class="jn-avatar" src="https://cdn-icons-png.flaticon.com/512/149/149071.png" alt="Team">' +
                    '<div class="jn-chat-info">' +
                        '<div class="jn-chat-header"><span class="jn-chat-name">' + escapeHtml(team.name) + '</span></div>' +
                        '<div class="jn-chat-sub">' + Number(team.members_count || 1) + ' joined · ' + Number(team.pending_count || 0) + ' pending</div>' +
                    '</div>' +
                    '<button type="button" class="jn-support-btn">OPEN</button>';
                card.onclick = () => window.openTeamChatPage(team);
                listEl.appendChild(card);
            });
        }

        window.filterMyCreatedTeams = function (query) {
            const q = String(query || '').trim().toLowerCase();
            if (!q) {
                renderMyCreatedTeams(cachedOwnedTeams);
                return;
            }
            renderMyCreatedTeams(cachedOwnedTeams.filter(t => String(t.name || '').toLowerCase().includes(q)));
        };

        window.openBuildTeamsPage = async function () {
            const identity = getActiveAccountIdentity();
            if (!identity) {
                window.location.href = '/login?type=personal&register=true';
                return;
            }
            const overlay = document.getElementById('buildTeamsOverlay');
            const listMode = document.getElementById('btListMode');
            const pickerMode = document.getElementById('btPickerMode');
            const nameMode = document.getElementById('btNameMode');
            const listEl = document.getElementById('btMyTeamsList');
            const filterEl = document.getElementById('btTeamsFilterInput');
            if (!overlay || !listEl) return;

            if (listMode) listMode.style.display = 'flex';
            if (pickerMode) pickerMode.style.display = 'none';
            if (nameMode) nameMode.style.display = 'none';
            if (filterEl) filterEl.value = '';
            document.body.classList.remove('viewing-other-profile');
            const _ff2 = document.querySelector('.fixed-footer');
            if (_ff2) _ff2.style.display = 'flex';
            overlay.style.bottom = '65px';
            overlay.style.display = 'flex';
            overlay.scrollTop = 0;
            listEl.innerHTML = '<div style="color:#888; font-size:13px; padding:8px 0;">Loading your connections...</div>';

            const teams = await fetchMyTeams();
            cachedOwnedTeams = teams.filter(t => t.is_owner);
            renderMyCreatedTeams(cachedOwnedTeams);
        };

        window.closeBuildTeamsPage = function () {
            const overlay = document.getElementById('buildTeamsOverlay');
            if (overlay) overlay.style.display = 'none';
        };

        function renderSelectedMemberChips() {
            const chipsEl = document.getElementById('btSelectedChips');
            if (!chipsEl) return;
            chipsEl.innerHTML = '';
            if (selectedTeamMembers.size === 0) {
                chipsEl.style.display = 'none';
                return;
            }
            chipsEl.style.display = 'flex';
            selectedTeamMembers.forEach((member, uid) => {
                const avatar = member.avatar_url || 'https://cdn-icons-png.flaticon.com/512/149/149071.png';
                const item = document.createElement('div');
                item.style.cssText = 'display:flex; flex-direction:column; align-items:center; width:58px; flex-shrink:0;';
                item.innerHTML =
                    '<div style="position:relative; width:46px; height:46px;">' +
                        '<img src="' + escapeHtml(avatar) + '" alt="" style="width:46px; height:46px; border-radius:50%; object-fit:cover; background:#2a2d32;" />' +
                        '<button type="button" style="position:absolute; right:-2px; bottom:-2px; width:18px; height:18px; border-radius:50%; border:2px solid #141618; background:#667781; color:#fff; font-size:11px; line-height:1; display:flex; align-items:center; justify-content:center; cursor:pointer; padding:0;">×</button>' +
                    '</div>' +
                    '<span style="font-size:11px; color:#e9edef; margin-top:4px; max-width:58px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; text-align:center;">' + escapeHtml((member.username || member.display_name || '').replace(/^@+/, '')) + '</span>';
                item.querySelector('button').onclick = () => {
                    selectedTeamMembers.delete(uid);
                    renderSelectedMemberChips();
                    const searchVal = document.getElementById('btMemberSearchInput')?.value || '';
                    loadTeamMemberSearchResults(searchVal);
                };
                chipsEl.appendChild(item);
            });
        }

        function highlightMatchedPrefix(text, query) {
            const safeText = escapeHtml(text || '');
            const q = String(query || '').trim().replace(/^@+/, '');
            if (!q) return safeText;
            const lower = String(text || '').toLowerCase();
            const idx = lower.indexOf(q.toLowerCase());
            if (idx === -1) return safeText;
            const before = escapeHtml(text.slice(0, idx));
            const match = escapeHtml(text.slice(idx, idx + q.length));
            const after = escapeHtml(text.slice(idx + q.length));
            return before + '<span style="color:#00a884;font-weight:700;">' + match + '</span>' + after;
        }

        async function loadTeamMemberSearchResults(query) {
            const resultsEl = document.getElementById('btMemberResultsList');
            if (!resultsEl) return;
            const identity = getActiveAccountIdentity();
            try {
                const url = '/api/teams/search-users?q=' + encodeURIComponent(query || '') +
                    (identity?.id ? ('&viewer_id=' + encodeURIComponent(identity.id)) : '');
                const res = await fetch(url, { credentials: 'include', cache: 'no-store' });
                const json = await res.json();
                const users = (res.ok && json?.success && Array.isArray(json.data)) ? json.data : [];

                if (users.length === 0) {
                    resultsEl.innerHTML = '<div style="padding:18px 16px; color:#888; font-size:13px;">No matching accounts found.</div>';
                    return;
                }

                resultsEl.innerHTML = '';
                users.forEach(u => {
                    const isSelected = selectedTeamMembers.has(u.id);
                    const row = document.createElement('div');
                    row.style.cssText = 'display:flex; align-items:center; justify-content:space-between; padding:11px 16px; border-bottom:1px solid #1d2024; cursor:pointer;';
                    const avatar = u.avatar_url || 'https://cdn-icons-png.flaticon.com/512/149/149071.png';
                    row.innerHTML =
                        '<div style="display:flex; align-items:center; gap:12px; min-width:0; flex:1;">' +
                            '<img src="' + escapeHtml(avatar) + '" alt="" style="width:42px; height:42px; border-radius:50%; object-fit:cover; background:#2a2d32; flex-shrink:0;" />' +
                            '<div style="min-width:0;">' +
                                '<div style="font-size:15px; color:#e9edef; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">' + highlightMatchedPrefix(u.username || u.display_name, query) + '</div>' +
                                '<div style="font-size:12px; color:#8696a0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">' + escapeHtml(u.display_name || '') + '</div>' +
                            '</div>' +
                        '</div>' +
                        '<div style="width:22px; height:22px; border-radius:50%; border:2px solid ' + (isSelected ? '#00a884' : '#667781') + '; background:' + (isSelected ? '#00a884' : 'transparent') + '; display:flex; align-items:center; justify-content:center; color:#111b21; font-size:12px; font-weight:700; flex-shrink:0;">' + (isSelected ? '✓' : '') + '</div>';
                    row.onclick = () => {
                        const errEl = document.getElementById('btPickerError');
                        if (errEl) errEl.style.display = 'none';
                        if (selectedTeamMembers.has(u.id)) {
                            selectedTeamMembers.delete(u.id);
                        } else {
                            selectedTeamMembers.set(u.id, u);
                        }
                        renderSelectedMemberChips();
                        loadTeamMemberSearchResults(document.getElementById('btMemberSearchInput')?.value || '');
                    };
                    resultsEl.appendChild(row);
                });
            } catch {
                resultsEl.innerHTML = '<div style="padding:18px 16px; color:#888; font-size:13px;">Failed to search accounts.</div>';
            }
        }

        window.openBuildTeamPicker = function () {
            const listMode = document.getElementById('btListMode');
            const pickerMode = document.getElementById('btPickerMode');
            const nameMode = document.getElementById('btNameMode');
            const searchInput = document.getElementById('btMemberSearchInput');
            const nameInput = document.getElementById('btTeamName');
            const errEl = document.getElementById('btPickerError');
            selectedTeamMembers.clear();
            renderSelectedMemberChips();
            setTeamStatusMsg('');
            if (errEl) errEl.style.display = 'none';
            if (nameInput) nameInput.value = '';
            if (searchInput) searchInput.value = '';
            if (listMode) listMode.style.display = 'none';
            if (nameMode) nameMode.style.display = 'none';
            if (pickerMode) pickerMode.style.display = 'flex';
            loadTeamMemberSearchResults('');
            if (searchInput) searchInput.focus();
        };

        window.closeBuildTeamPicker = function () {
            const listMode = document.getElementById('btListMode');
            const pickerMode = document.getElementById('btPickerMode');
            const nameMode = document.getElementById('btNameMode');
            if (pickerMode) pickerMode.style.display = 'none';
            if (nameMode) nameMode.style.display = 'none';
            if (listMode) listMode.style.display = 'flex';
        };

        window.openBuildTeamNameStep = function () {
            const errEl = document.getElementById('btPickerError');
            if (selectedTeamMembers.size === 0) {
                if (errEl) {
                    errEl.textContent = 'Select at least 1 ∞username to invite to your team.';
                    errEl.style.display = 'block';
                }
                return;
            }
            if (errEl) errEl.style.display = 'none';

            const pickerMode = document.getElementById('btPickerMode');
            const nameMode = document.getElementById('btNameMode');
            const nameInput = document.getElementById('btTeamName');
            const labelEl = document.getElementById('btSelectedSummaryLabel');
            const gridEl = document.getElementById('btSelectedSummaryGrid');

            setTeamStatusMsg('');
            if (labelEl) labelEl.textContent = 'Members to invite (' + selectedTeamMembers.size + ')';
            if (gridEl) {
                gridEl.innerHTML = '';
                selectedTeamMembers.forEach((member) => {
                    const avatar = member.avatar_url || 'https://cdn-icons-png.flaticon.com/512/149/149071.png';
                    const item = document.createElement('div');
                    item.style.cssText = 'display:flex; flex-direction:column; align-items:center; width:64px;';
                    item.innerHTML =
                        '<img src="' + escapeHtml(avatar) + '" alt="" style="width:48px; height:48px; border-radius:50%; object-fit:cover; background:#2a2d32;" />' +
                        '<span style="font-size:11px; color:#e9edef; margin-top:4px; max-width:64px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; text-align:center;">' + escapeHtml(member.username || member.display_name) + '</span>';
                    gridEl.appendChild(item);
                });
            }

            if (pickerMode) pickerMode.style.display = 'none';
            if (nameMode) nameMode.style.display = 'flex';
            if (nameInput) nameInput.focus();
        };

        window.backToBuildTeamPicker = function () {
            const pickerMode = document.getElementById('btPickerMode');
            const nameMode = document.getElementById('btNameMode');
            if (nameMode) nameMode.style.display = 'none';
            if (pickerMode) pickerMode.style.display = 'flex';
        };

        window.onTeamMemberSearchInput = function (val) {
            if (memberSearchTimer) clearTimeout(memberSearchTimer);
            memberSearchTimer = loadTeamMemberSearchResults(val);
        };

        window.clearTeamMemberSearch = function () {
            const searchInput = document.getElementById('btMemberSearchInput');
            if (searchInput) {
                searchInput.value = '';
                searchInput.focus();
            }
            loadTeamMemberSearchResults('');
        };

        window.submitCreateTeam = async function () {
            const identity = getActiveAccountIdentity();
            if (!identity || !identity.id) {
                window.location.href = '/login?type=personal&register=true';
                return;
            }
            const nameEl = document.getElementById('btTeamName');
            const btn = document.getElementById('btCreateBtn');
            const name = (nameEl?.value || '').trim();
            const invite_usernames = Array.from(selectedTeamMembers.values()).map(m => m.username).filter(Boolean);

            if (!name) {
                setTeamStatusMsg('Please enter a group name.', true);
                if (nameEl) nameEl.focus();
                return;
            }

            if (btn) btn.disabled = true;
            setTeamStatusMsg('Creating group & sending join requests...', false);
            try {
                const res = await fetch('/api/teams', {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name,
                        owner_id: identity.id,
                        account_type: identity.accountType,
                        invite_usernames
                    })
                });
                const json = await res.json();
                if (!res.ok || !json?.success) {
                    setTeamStatusMsg(json?.error?.message || 'Could not create team.', true);
                    return;
                }
                selectedTeamMembers.clear();
                renderSelectedMemberChips();
                if (nameEl) nameEl.value = '';
                await window.openBuildTeamsPage();
            } catch {
                setTeamStatusMsg('Network error creating team.', true);
            } finally {
                if (btn) btn.disabled = false;
            }
        };

        window.openJoinTeamsPage = async function () {
            const identity = getActiveAccountIdentity();
            if (!identity || !identity.id) {
                window.location.href = '/login?type=personal&register=true';
                return;
            }
            const overlay = document.getElementById('joinTeamsOverlay');
            const listEl = document.getElementById('jtChatList');
            if (!overlay || !listEl) return;

            overlay.style.display = 'flex';
            overlay.scrollTop = 0;
            listEl.innerHTML = '<div class="jn-empty-state">Loading connections &amp; join requests...</div>';

            const teams = await fetchMyTeams();
            const pending = teams.filter(t => t.membership_status === 'pending');
            const joined = teams.filter(t => t.membership_status === 'accepted');

            listEl.innerHTML = '';

            if (pending.length === 0 && joined.length === 0) {
                listEl.innerHTML = '<div class="jn-empty-state">No invitations yet or neither joined yet.</div>';
                return;
            }

            if (pending.length > 0) {
                const hdr = document.createElement('div');
                hdr.style.cssText = 'padding:10px 16px; font-size:12px; font-weight:700; color:#25d366; letter-spacing:0.5px;';
                hdr.textContent = 'JOIN REQUESTS (' + pending.length + ')';
                listEl.appendChild(hdr);

                pending.forEach(team => {
                    const row = document.createElement('div');
                    row.className = 'jn-chat-item';
                    row.style.cursor = 'default';
                    row.innerHTML =
                        '<img class="jn-avatar" src="https://cdn-icons-png.flaticon.com/512/149/149071.png" alt="Team">' +
                        '<div class="jn-chat-info">' +
                            '<div class="jn-chat-header"><span class="jn-chat-name">' + escapeHtml(team.name) + '</span></div>' +
                            '<div class="jn-chat-sub">Invited by ' + escapeHtml(team.owner_username || 'owner') + '</div>' +
                        '</div>' +
                        '<div style="display:flex; gap:6px; flex-shrink:0;">' +
                            '<button type="button" class="jn-support-btn" data-act="accept">JOIN</button>' +
                            '<button type="button" class="jn-support-btn" style="background:#333; color:#fff;" data-act="decline">DECLINE</button>' +
                        '</div>';
                    row.querySelector('[data-act="accept"]').onclick = () => window.respondToTeamInvite(team.id, 'accept');
                    row.querySelector('[data-act="decline"]').onclick = () => window.respondToTeamInvite(team.id, 'decline');
                    listEl.appendChild(row);
                });
            }

            if (joined.length > 0) {
                const hdr2 = document.createElement('div');
                hdr2.style.cssText = 'padding:12px 16px 6px; font-size:12px; font-weight:700; color:#9ba3ab; letter-spacing:0.5px;';
                hdr2.textContent = 'MY CONNECTIONS (' + joined.length + ')';
                listEl.appendChild(hdr2);

                joined.forEach(team => {
                    const row = document.createElement('div');
                    row.className = 'jn-chat-item';
                    row.innerHTML =
                        '<img class="jn-avatar" src="https://cdn-icons-png.flaticon.com/512/149/149071.png" alt="Team">' +
                        '<div class="jn-chat-info">' +
                            '<div class="jn-chat-header"><span class="jn-chat-name">' + escapeHtml(team.name) + '</span></div>' +
                            '<div class="jn-chat-sub">' + Number(team.members_count || 1) + ' members</div>' +
                        '</div>' +
                        '<button type="button" class="jn-support-btn">CHAT</button>';
                    row.onclick = () => window.openTeamChatPage(team);
                    listEl.appendChild(row);
                });
            }
        };

        window.closeJoinTeamsPage = function () {
            const overlay = document.getElementById('joinTeamsOverlay');
            if (overlay) overlay.style.display = 'none';
        };

        window.respondToTeamInvite = async function (teamId, action) {
            const identity = getActiveAccountIdentity();
            if (!identity || !identity.id) return;
            try {
                const res = await fetch('/api/teams/' + encodeURIComponent(teamId) + '/respond', {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action, user_id: identity.id })
                });
                if (res.ok) {
                    await window.openJoinTeamsPage();
                }
            } catch {}
        };

        window.openTeamChatPage = async function (team) {
            const overlay = document.getElementById('teamChatOverlay');
            const nameEl = document.getElementById('tcTeamName');
            const subEl = document.getElementById('tcTeamSub');
            const bodyEl = document.getElementById('tcChatBody');
            const invBtn = document.getElementById('tcInviteBtn');
            if (!overlay || !bodyEl || !team) return;

            activeTeamChat = team;
            if (nameEl) nameEl.textContent = team.name;
            if (subEl) subEl.textContent = '● ' + Number(team.members_count || 1) + ' members · Private Team';
            if (invBtn) invBtn.style.display = team.is_owner ? 'inline-block' : 'none';

            overlay.style.display = 'flex';
            bodyEl.innerHTML = '<div class="nc-date-label">TODAY</div><div style="text-align:center;color:#888;font-size:12px;">Loading team messages...</div>';

            const identity = getActiveAccountIdentity();
            try {
                const res = await fetch('/api/teams/' + encodeURIComponent(team.id) + '/messages?viewer_id=' + encodeURIComponent(identity?.id || ''), {
                    credentials: 'include',
                    cache: 'no-store'
                });
                const json = await res.json();
                bodyEl.innerHTML = '<div class="nc-date-label">TODAY</div>';
                if (!res.ok || !json?.success) {
                    bodyEl.innerHTML += '<div style="text-align:center;color:#ff6b6b;font-size:13px;padding:16px;">' + escapeHtml(json?.error?.message || 'Only joined members can view this chat.') + '</div>';
                    return;
                }
                const msgs = Array.isArray(json.data) ? json.data : [];
                msgs.forEach(m => {
                    const isSent = Boolean(identity?.id && String(m.sender_id) === String(identity.id));
                    const timeStr = m.created_at ? new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
                    appendNetworkMessageToDom(bodyEl, m.content, timeStr, isSent, m.sender_username || '');
                });
                bodyEl.scrollTop = bodyEl.scrollHeight;
            } catch {
                bodyEl.innerHTML = '<div class="nc-date-label">TODAY</div>';
            }
        };

        window.closeTeamChatPage = function () {
            const overlay = document.getElementById('teamChatOverlay');
            if (overlay) overlay.style.display = 'none';
            activeTeamChat = null;
        };

        window.sendTeamMessage = async function () {
            if (!activeTeamChat) return;
            const input = document.getElementById('tcMessageInput');
            const bodyEl = document.getElementById('tcChatBody');
            const content = (input?.value || '').trim();
            if (!content) return;

            const identity = getActiveAccountIdentity();
            if (!identity || !identity.id) return;

            input.value = '';
            try {
                const res = await fetch('/api/teams/' + encodeURIComponent(activeTeamChat.id) + '/messages', {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ content, sender_id: identity.id })
                });
                const json = await res.json();
                if (res.ok && json?.success && json.data) {
                    const timeStr = json.data.created_at ? new Date(json.data.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
                    appendNetworkMessageToDom(bodyEl, json.data.content, timeStr, true, json.data.sender_username || '');
                    bodyEl.scrollTop = bodyEl.scrollHeight;
                }
            } catch {}
        };

        window.inviteMoreTeamMembers = async function () {
            if (!activeTeamChat || !activeTeamChat.is_owner) return;
            const raw = window.prompt('Enter ∞username(s) to send team join requests (comma separated):');
            if (!raw || !raw.trim()) return;
            const usernames = raw.split(/[,\s]+/).map(s => s.trim()).filter(Boolean);
            const identity = getActiveAccountIdentity();
            if (!identity || !identity.id || usernames.length === 0) return;
            try {
                const res = await fetch('/api/teams/' + encodeURIComponent(activeTeamChat.id) + '/invite', {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ usernames, user_id: identity.id })
                });
                const json = await res.json();
                if (res.ok && json?.success) {
                    const inv = json.data?.invited_usernames || [];
                    const nf = json.data?.not_found_usernames || [];
                    alert((inv.length ? 'Sent join requests to: ' + inv.join(', ') + '. ' : '') + (nf.length ? 'Not found: ' + nf.join(', ') : ''));
                }
            } catch {}
        };


        /* === INDIVIDUAL 1-ON-1 SEARCH & DIRECT CHAT === */
        let activeIndividualPeer = null;
        let indSearchTimer = null;

        async function loadIndividualUsersAndChats(query) {
            const listEl = document.getElementById('indResultsList');
            if (!listEl) return;
            const identity = getActiveAccountIdentity();
            const viewerId = identity?.id || '';
            const trimmed = String(query || '').trim();

            try {
                if (!trimmed) {
                    const [recentRes, usersRes] = await Promise.all([
                        viewerId
                            ? fetch('/api/direct-messages?viewer_id=' + encodeURIComponent(viewerId), { credentials: 'include', cache: 'no-store' })
                            : Promise.resolve(null),
                        fetch('/api/teams/search-users?q=&viewer_id=' + encodeURIComponent(viewerId), { credentials: 'include', cache: 'no-store' })
                    ]);

                    const recentJson = recentRes && recentRes.ok ? await recentRes.json() : null;
                    const usersJson = usersRes && usersRes.ok ? await usersRes.json() : null;
                    const recent = (recentJson?.success && Array.isArray(recentJson.data)) ? recentJson.data : [];
                    const allUsers = (usersJson?.success && Array.isArray(usersJson.data)) ? usersJson.data : [];

                    listEl.innerHTML = '';
                    const recentIds = new Set(recent.map(r => r.id));

                    if (recent.length > 0) {
                        const hdr = document.createElement('div');
                        hdr.style.cssText = 'padding:10px 16px 6px; font-size:12px; font-weight:700; color:#25d366; letter-spacing:0.5px;';
                        hdr.textContent = 'RECENT CHATS';
                        listEl.appendChild(hdr);

                        recent.forEach(u => {
                            const row = document.createElement('div');
                            row.className = 'jn-chat-item';
                            const avatar = u.avatar_url || 'https://cdn-icons-png.flaticon.com/512/149/149071.png';
                            row.innerHTML =
                                '<img class="jn-avatar" src="' + escapeHtml(avatar) + '" alt="">' +
                                '<div class="jn-chat-info">' +
                                    '<div class="jn-chat-header"><span class="jn-chat-name">' + escapeHtml(u.username || u.display_name) + '</span></div>' +
                                    '<div class="jn-chat-sub">' + escapeHtml(u.last_message || u.display_name || '') + '</div>' +
                                '</div>' +
                                '<button type="button" class="jn-support-btn">CHAT</button>';
                            const avEl = row.querySelector('.jn-avatar');
                            if (avEl) {
                                avEl.style.cursor = 'pointer';
                                avEl.addEventListener('click', (ev) => {
                                    ev.stopPropagation();
                                    if (typeof window.openProfileFromAccountEntity === 'function') window.openProfileFromAccountEntity(u);
                                });
                            }
                            row.onclick = () => window.openIndividualChat(u);
                            listEl.appendChild(row);
                        });
                    }

                    const others = allUsers.filter(u => !recentIds.has(u.id));
                    if (others.length > 0) {
                        const hdr2 = document.createElement('div');
                        hdr2.style.cssText = 'padding:12px 16px 6px; font-size:12px; font-weight:700; color:#9ba3ab; letter-spacing:0.5px;';
                        hdr2.textContent = 'ACCOUNTS';
                        listEl.appendChild(hdr2);

                        others.forEach(u => {
                            const row = document.createElement('div');
                            row.className = 'jn-chat-item';
                            const avatar = u.avatar_url || 'https://cdn-icons-png.flaticon.com/512/149/149071.png';
                            row.innerHTML =
                                '<img class="jn-avatar" src="' + escapeHtml(avatar) + '" alt="">' +
                                '<div class="jn-chat-info">' +
                                    '<div class="jn-chat-header"><span class="jn-chat-name">' + escapeHtml(u.username || u.display_name) + '</span></div>' +
                                    '<div class="jn-chat-sub">' + escapeHtml(u.display_name || '') + '</div>' +
                                '</div>' +
                                '<button type="button" class="jn-support-btn">CHAT</button>';
                            const avEl = row.querySelector('.jn-avatar');
                            if (avEl) {
                                avEl.style.cursor = 'pointer';
                                avEl.addEventListener('click', (ev) => {
                                    ev.stopPropagation();
                                    if (typeof window.openProfileFromAccountEntity === 'function') window.openProfileFromAccountEntity(u);
                                });
                            }
                            row.onclick = () => window.openIndividualChat(u);
                            listEl.appendChild(row);
                        });
                    }

                    if (recent.length === 0 && others.length === 0) {
                        listEl.innerHTML = '<div style="padding:20px 16px; color:#888; font-size:13px; text-align:center;">No accounts found yet.</div>';
                    }
                    return;
                }

                const res = await fetch('/api/teams/search-users?q=' + encodeURIComponent(trimmed) + '&viewer_id=' + encodeURIComponent(viewerId), {
                    credentials: 'include',
                    cache: 'no-store'
                });
                const json = await res.json();
                const users = (res.ok && json?.success && Array.isArray(json.data)) ? json.data : [];

                if (users.length === 0) {
                    listEl.innerHTML = '<div style="padding:20px 16px; color:#888; font-size:13px; text-align:center;">No matching accounts found.</div>';
                    return;
                }

                listEl.innerHTML = '';
                users.forEach(u => {
                    const row = document.createElement('div');
                    row.className = 'jn-chat-item';
                    const avatar = u.avatar_url || 'https://cdn-icons-png.flaticon.com/512/149/149071.png';
                    row.innerHTML =
                        '<img class="jn-avatar" src="' + escapeHtml(avatar) + '" alt="">' +
                        '<div class="jn-chat-info">' +
                            '<div class="jn-chat-header"><span class="jn-chat-name">' + highlightMatchedPrefix(u.username || u.display_name, trimmed) + '</span></div>' +
                            '<div class="jn-chat-sub">' + escapeHtml(u.display_name || '') + '</div>' +
                        '</div>' +
                        '<button type="button" class="jn-support-btn">CHAT</button>';
                    const avEl = row.querySelector('.jn-avatar');
                    if (avEl) {
                        avEl.style.cursor = 'pointer';
                        avEl.addEventListener('click', (ev) => {
                            ev.stopPropagation();
                            if (typeof window.openProfileFromAccountEntity === 'function') window.openProfileFromAccountEntity(u);
                        });
                    }
                    row.onclick = () => window.openIndividualChat(u);
                    listEl.appendChild(row);
                });
            } catch {
                listEl.innerHTML = '<div style="padding:20px 16px; color:#888; font-size:13px; text-align:center;">Failed to load accounts.</div>';
            }
        }

        window.openIndividualPage = async function () {
            const identity = getActiveAccountIdentity();
            if (!identity) {
                window.location.href = '/login?type=personal&register=true';
                return;
            }
            const overlay = document.getElementById('individualOverlay');
            const input = document.getElementById('indSearchInput');
            const listEl = document.getElementById('indResultsList');
            if (!overlay || !listEl) return;

            if (input) input.value = '';
            overlay.style.display = 'flex';
            overlay.scrollTop = 0;
            listEl.innerHTML = '<div style="padding:20px 16px; color:#888; font-size:13px; text-align:center;">Loading accounts...</div>';
            await loadIndividualUsersAndChats('');
        };

        window.closeIndividualPage = function () {
            const overlay = document.getElementById('individualOverlay');
            if (overlay) overlay.style.display = 'none';
        };

        window.onIndividualSearchInput = function (val) {
            if (indSearchTimer) clearTimeout(indSearchTimer);
            indSearchTimer = loadIndividualUsersAndChats(val);
        };

        window.openIndividualChat = async function (peer) {
            const overlay = document.getElementById('individualChatOverlay');
            const nameEl = document.getElementById('icPeerName');
            const subEl = document.getElementById('icPeerSub');
            const imgEl = document.getElementById('icProfileImg');
            const bodyEl = document.getElementById('icChatBody');
            if (!overlay || !bodyEl || !peer) return;

            activeIndividualPeer = peer;
            if (nameEl) nameEl.textContent = peer.username || peer.display_name || 'User';
            if (subEl) subEl.textContent = '● ' + (peer.display_name || 'Direct Chat');
            if (imgEl) imgEl.src = peer.avatar_url || 'https://cdn-icons-png.flaticon.com/512/149/149071.png';

            overlay.style.display = 'flex';
            bodyEl.innerHTML = '<div class="nc-date-label">TODAY</div><div style="text-align:center;color:#888;font-size:12px;">Loading messages...</div>';

            const identity = getActiveAccountIdentity();
            try {
                const res = await fetch('/api/direct-messages/' + encodeURIComponent(peer.id) + '?viewer_id=' + encodeURIComponent(identity?.id || ''), {
                    credentials: 'include',
                    cache: 'no-store'
                });
                const json = await res.json();
                bodyEl.innerHTML = '<div class="nc-date-label">TODAY</div>';
                const msgs = (res.ok && json?.success && Array.isArray(json.data)) ? json.data : [];
                msgs.forEach(m => {
                    const isSent = Boolean(identity?.id && String(m.sender_id) === String(identity.id));
                    const timeStr = m.created_at ? new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
                    appendNetworkMessageToDom(bodyEl, m.content, timeStr, isSent, '');
                });
                bodyEl.scrollTop = bodyEl.scrollHeight;
            } catch {
                bodyEl.innerHTML = '<div class="nc-date-label">TODAY</div>';
            }
        };

        window.closeIndividualChat = function () {
            const overlay = document.getElementById('individualChatOverlay');
            if (overlay) overlay.style.display = 'none';
            activeIndividualPeer = null;
        };

        window.sendIndividualMessage = async function () {
            if (!activeIndividualPeer) return;
            const input = document.getElementById('icMessageInput');
            const bodyEl = document.getElementById('icChatBody');
            const content = (input?.value || '').trim();
            if (!content) return;

            const identity = getActiveAccountIdentity();
            if (!identity || !identity.id) return;

            input.value = '';
            try {
                const res = await fetch('/api/direct-messages/' + encodeURIComponent(activeIndividualPeer.id), {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ content, sender_id: identity.id })
                });
                const json = await res.json();
                if (res.ok && json?.success && json.data) {
                    const timeStr = json.data.created_at ? new Date(json.data.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
                    appendNetworkMessageToDom(bodyEl, json.data.content, timeStr, true, '');
                    bodyEl.scrollTop = bodyEl.scrollHeight;
                }
            } catch {}
        };


        /* === MYSELF PRIVATE SAVED CHAT (TEXT, PHOTO, VIDEO, FILE, AUDIO) === */
        let pendingMyselfFile = null;

        function appendMyselfItemToDom(chatBody, item) {
            if (!chatBody || !item) return;
            const bubble = document.createElement('div');
            bubble.className = 'nc-message nc-sent';
            bubble.dataset.itemId = item.id || '';

            let mediaHtml = '';
            const url = escapeHtml(item.media_url || '');
            const fname = escapeHtml(item.file_name || 'Attachment');

            if (item.item_type === 'image' && item.media_url) {
                mediaHtml = '<img src="' + url + '" alt="' + fname + '" style="max-width:100%; border-radius:8px; margin-bottom:6px; display:block;" />';
            } else if (item.item_type === 'video' && item.media_url) {
                mediaHtml = '<video src="' + url + '" controls playsinline style="max-width:100%; border-radius:8px; margin-bottom:6px; display:block;"></video>';
            } else if (item.item_type === 'audio' && item.media_url) {
                mediaHtml = '<audio src="' + url + '" controls style="width:220px; max-width:100%; margin-bottom:6px; display:block;"></audio>';
            } else if (item.item_type === 'file' && item.media_url) {
                mediaHtml = '<a href="' + url + '" download="' + fname + '" target="_blank" rel="noopener noreferrer" style="display:flex; align-items:center; gap:8px; background:rgba(0,0,0,0.25); padding:8px 10px; border-radius:8px; color:#fff; text-decoration:none; margin-bottom:6px; font-size:13px;"><i class="fa-solid fa-file-arrow-down" style="color:#25d366;"></i><span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">' + fname + '</span></a>';
            }

            const textHtml = item.content ? '<div style="white-space:pre-wrap;">' + escapeHtml(item.content) + '</div>' : '';
            const timeStr = item.created_at ? new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';

            bubble.innerHTML =
                mediaHtml +
                textHtml +
                '<div class="nc-time" style="display:flex; align-items:center; justify-content:flex-end; gap:8px;">' +
                    '<span>' + escapeHtml(timeStr) + '</span>' +
                    '<button type="button" onclick="deleteMyselfItem(\'' + escapeHtml(item.id || '') + '\', this)" title="Delete" style="background:none; border:none; color:#aaa; cursor:pointer; font-size:11px; padding:0;"><i class="fa-solid fa-trash"></i></button>' +
                '</div>';

            chatBody.appendChild(bubble);
        }

        window.openMyselfComposer = function () {
            const bodyEl = document.getElementById('msChatBody');
            const panelEl = document.getElementById('msAttachPanel');
            if (bodyEl) bodyEl.style.display = 'none';
            if (panelEl) panelEl.style.display = 'flex';
        };

        window.closeMyselfComposer = function () {
            const bodyEl = document.getElementById('msChatBody');
            const panelEl = document.getElementById('msAttachPanel');
            if (panelEl) panelEl.style.display = 'none';
            if (bodyEl) bodyEl.style.display = 'flex';
        };

        window.syncMyselfTextFromBar = function (val) {
            const panelInput = document.getElementById('msPanelTextInput');
            if (panelInput && panelInput.value !== val) panelInput.value = val;
        };

        window.syncMyselfTextFromPanel = function (val) {
            const barInput = document.getElementById('msMessageInput');
            if (barInput && barInput.value !== val) barInput.value = val;
        };

        window.onMyselfFileSelected = function (inputEl) {
            const file = inputEl?.files?.[0] || null;
            pendingMyselfFile = file;
            const bar = document.getElementById('msPendingFileBar');
            const nameEl = document.getElementById('msPendingFileName');
            if (file && bar && nameEl) {
                nameEl.textContent = 'Ready to save: ' + file.name;
                bar.style.display = 'flex';
            } else if (bar) {
                bar.style.display = 'none';
            }
        };

        window.clearMyselfPendingFile = function () {
            pendingMyselfFile = null;
            document.querySelectorAll('#msAttachPanel input[type="file"]').forEach(inp => { inp.value = ''; });
            const bar = document.getElementById('msPendingFileBar');
            if (bar) bar.style.display = 'none';
        };

        window.openMyselfPage = async function () {
            const identity = getActiveAccountIdentity();
            if (!identity || !identity.id) {
                window.location.href = '/login?type=personal&register=true';
                return;
            }
            const overlay = document.getElementById('myselfOverlay');
            const bodyEl = document.getElementById('msChatBody');
            const nameEl = document.getElementById('msHeaderName');
            if (!overlay || !bodyEl) return;

            if (nameEl) nameEl.textContent = 'Myself (' + (identity.username || 'Private') + ')';
            window.clearMyselfPendingFile();
            window.closeMyselfComposer();
            const barInput = document.getElementById('msMessageInput');
            const panelInput = document.getElementById('msPanelTextInput');
            if (barInput) barInput.value = '';
            if (panelInput) panelInput.value = '';

            overlay.style.display = 'flex';
            bodyEl.innerHTML = '<div style="text-align:center;color:#888;font-size:12px;margin-top:12px;">Loading your saved items...</div>';

            try {
                const url = '/api/myself?viewer_id=' + encodeURIComponent(identity.id) + '&account_type=' + encodeURIComponent(identity.accountType || 'personal');
                const res = await fetch(url, { credentials: 'include', cache: 'no-store' });
                const json = await res.json();
                bodyEl.innerHTML = '';
                const items = (res.ok && json?.success && Array.isArray(json.data)) ? json.data : [];
                if (items.length === 0) {
                    bodyEl.innerHTML = '<div style="text-align:center;color:#888;font-size:13px;padding:16px;">Tap the message bar below to add text, image, video, audio, or file.</div>';
                } else {
                    items.forEach(item => appendMyselfItemToDom(bodyEl, item));
                }
                bodyEl.scrollTop = bodyEl.scrollHeight;
            } catch {
                bodyEl.innerHTML = '';
            }
        };

        window.closeMyselfPage = function () {
            const panelEl = document.getElementById('msAttachPanel');
            if (panelEl && panelEl.style.display !== 'none') {
                window.closeMyselfComposer();
                return;
            }
            const overlay = document.getElementById('myselfOverlay');
            if (overlay) overlay.style.display = 'none';
        };

        window.sendMyselfItem = async function () {
            const identity = getActiveAccountIdentity();
            if (!identity || !identity.id) return;
            const barInput = document.getElementById('msMessageInput');
            const panelInput = document.getElementById('msPanelTextInput');
            const sendBtn = document.getElementById('msSendBtn');
            const bodyEl = document.getElementById('msChatBody');

            const text = ((panelInput?.value || '') || (barInput?.value || '')).trim();
            const file = pendingMyselfFile;
            if (!text && !file) {
                window.closeMyselfComposer();
                return;
            }

            if (sendBtn) sendBtn.disabled = true;
            try {
                let res;
                if (file) {
                    const fd = new FormData();
                    fd.append('owner_id', identity.id);
                    fd.append('account_type', identity.accountType || 'personal');
                    fd.append('content', text);
                    fd.append('file', file);
                    res = await fetch('/api/myself', {
                        method: 'POST',
                        credentials: 'include',
                        body: fd
                    });
                } else {
                    res = await fetch('/api/myself', {
                        method: 'POST',
                        credentials: 'include',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            owner_id: identity.id,
                            account_type: identity.accountType || 'personal',
                            content: text
                        })
                    });
                }

                const json = await res.json();
                if (res.ok && json?.success && json.data) {
                    if (barInput) barInput.value = '';
                    if (panelInput) panelInput.value = '';
                    window.clearMyselfPendingFile();
                    window.closeMyselfComposer();
                    const emptyHint = bodyEl?.querySelector('div[style*="Tap the message bar"]');
                    if (emptyHint) emptyHint.remove();
                    appendMyselfItemToDom(bodyEl, json.data);
                    if (bodyEl) bodyEl.scrollTop = bodyEl.scrollHeight;
                }
            } catch {} finally {
                if (sendBtn) sendBtn.disabled = false;
            }
        };

        window.deleteMyselfItem = async function (itemId, btnEl) {
            if (!itemId) return;
            const identity = getActiveAccountIdentity();
            if (!identity || !identity.id) return;
            try {
                const res = await fetch('/api/myself?id=' + encodeURIComponent(itemId) + '&viewer_id=' + encodeURIComponent(identity.id), {
                    method: 'DELETE',
                    credentials: 'include'
                });
                if (res.ok) {
                    btnEl?.closest('.nc-message')?.remove();
                }
            } catch {}
        };


        /* === AUTHOR PROFILE PAGE ON POST AVATAR CLICK === */
        function normalizeAuthorToken(val) {
            return String(val || '').replace(/^(?:♾️|♾|∞|@)+/gu, '').trim().toLowerCase();
        }

        window.switchAuthorProfileTab = function (tab, btnEl) {
            const infoSec = document.getElementById('apInfoSection');
            const feedSec = document.getElementById('apFeedSection');
            const tabInfo = document.getElementById('apTabInfo');
            const tabFeed = document.getElementById('apTabFeed');
            if (tabInfo) tabInfo.classList.toggle('active', tab === 'info');
            if (tabFeed) tabFeed.classList.toggle('active', tab === 'feed');
            if (infoSec) infoSec.style.display = tab === 'info' ? 'block' : 'none';
            if (feedSec) feedSec.style.display = tab === 'feed' ? 'block' : 'none';
            if (typeof window.checkActiveFeedShimmer === 'function') window.checkActiveFeedShimmer();
        };

        window.openReadOnlyWorkerProfile = function (authorId, prefill) {
            var _wHandle = (prefill && (prefill.username || prefill.handle)) || window.__lastReadonlyWorkerUsername || '';
            if (typeof window.__maybePromptOwnAccount === 'function' && window.__maybePromptOwnAccount(authorId, _wHandle, () => window.openReadOnlyWorkerProfile(authorId, prefill))) {
                return;
            }
            try { if (_wHandle && typeof window.setInfinityProfileUrl === 'function') window.setInfinityProfileUrl(_wHandle); } catch (_) {}
            const workerProfileFrame = document.getElementById('workerProfileFrame');
            const srcEl = document.getElementById('workerProfileDocumentSource');
            const overlay = document.getElementById('workerProfileOverlay');
            if (!workerProfileFrame || !srcEl || !overlay) return;
            const rawHtml = srcEl.content.textContent || '';
            if (!rawHtml) return;

            const targetUidStr = String(authorId || '').trim();
            overlay.dataset.activeAuthorId = targetUidStr;
            const cache = window.__infinityCache || {};
            const preloadedWorkerProfile = cache.workerProfiles?.get ? (cache.workerProfiles.get(targetUidStr) || null) : null;
            const preloadedWorkerContact = cache.contacts?.get ? (cache.contacts.get(targetUidStr) || null) : null;
            const preloadedWorkerAvatar = cache.avatars?.get ? (cache.avatars.get(targetUidStr) || '') : '';
            const preloadedWorkerPosts = (cache.allHomeLoaded && cache.postsByAuthorId?.get)
                ? (cache.postsByAuthorId.get(targetUidStr) || [])
                : null;
            const readonlyScript = `<style>
.header-image-btn, .header-ellipse-btn, .section-edit, .edit-btn, .edit-button, .upload-btn, input[type="file"] {
  display: none !important;
}
</style>
<script>
(function(){
  const targetUid = ${JSON.stringify(targetUidStr)};
  window.__INFINITY_READONLY_WORKER__ = true;
  window.__INFINITY_READONLY_TARGET_UID__ = targetUid;
  window.__INFINITY_READONLY_PREFILL__ = ${JSON.stringify(prefill || null)};
  window.__INFINITY_READONLY_TARGET_USERNAME__ = ${JSON.stringify((prefill && prefill.username) ? prefill.username : (window.__lastReadonlyWorkerUsername || ''))};
  window.__INFINITY_PRELOADED_WORKER_PROFILE__ = ${JSON.stringify(preloadedWorkerProfile)};
  window.__INFINITY_PRELOADED_WORKER_CONTACT__ = ${JSON.stringify(preloadedWorkerContact)};
  window.__INFINITY_PRELOADED_WORKER_AVATAR__ = ${JSON.stringify(preloadedWorkerAvatar)};
  window.__INFINITY_PRELOADED_WORKER_POSTS__ = ${JSON.stringify(preloadedWorkerPosts)};
  try {
    const origGetItem = Storage.prototype.getItem;
    const origSetItem = Storage.prototype.setItem;
    Storage.prototype.getItem = function(k) {
      if (String(k || '').toLowerCase().includes('worker')) return null;
      return origGetItem.call(this, k);
    };
    Storage.prototype.setItem = function(k, v) {
      if (String(k || '').toLowerCase().includes('worker')) return;
      return origSetItem.call(this, k, v);
    };
  } catch {}
  const origFetch = window.fetch.bind(window);
  window.fetch = function(input, init) {
    try {
      window.__INFINITY_READONLY_WORKER__ = true;
      const urlStr = typeof input === 'string' ? input : (input && input.url ? input.url : '');
      if (urlStr.includes('/api/posts/feed') && targetUid) {
        return origFetch('/api/posts/feed?feed_type=author&author_id=' + encodeURIComponent(targetUid) + '&limit=all', init);
      }
      if ((urlStr.includes('/api/worker/profile') || urlStr.includes('/api/profile/contact') || urlStr.includes('/api/profile/avatar')) && targetUid && (!init || !init.method || init.method.toUpperCase() === 'GET')) {
        let nextUrl = urlStr;
        if (/user_id=[^&]*/.test(nextUrl)) {
          nextUrl = nextUrl.replace(/user_id=[^&]*/, 'user_id=' + encodeURIComponent(targetUid));
        } else {
          const sep = nextUrl.includes('?') ? '&' : '?';
          nextUrl = nextUrl + sep + 'user_id=' + encodeURIComponent(targetUid);
        }
        return origFetch(nextUrl, init);
      }
      if (init && init.method && ['POST','PUT','PATCH','DELETE'].includes(init.method.toUpperCase())) {
        if (urlStr.includes('/api/worker/')) {
          return Promise.resolve(new Response(JSON.stringify({ success: false, error: { message: 'Read-only view' } }), { status: 403 }));
        }
      }
    } catch {}
    return origFetch(input, init);
  };
  function enforceReadOnly() {
    document.querySelectorAll('input[type="file"], .header-image-btn, .header-ellipse-btn, .section-edit').forEach(el => { el.style.display = 'none'; });
    document.querySelectorAll('button, .edit-btn, .upload-btn').forEach(el => {
      if (el.closest('.back-btn') || el.classList.contains('back-btn') || /back|close/i.test(el.getAttribute('aria-label') || '') || /closeWorkerProfilePage/i.test(el.getAttribute('onclick') || '')) return;
      const meta = (el.textContent || '') + ' ' + (el.className || '') + ' ' + (el.getAttribute('onclick') || '');
      if (/edit|save|add|upload|delete|remove|update|choose/i.test(meta)) {
        el.style.display = 'none';
      }
    });
    document.querySelectorAll('input, textarea, select').forEach(el => { el.disabled = true; el.readOnly = true; });
    document.querySelectorAll('[contenteditable]').forEach(el => el.removeAttribute('contenteditable'));
  }
  document.addEventListener('DOMContentLoaded', () => {
    enforceReadOnly();
    setTimeout(enforceReadOnly, 400);
    setTimeout(enforceReadOnly, 1200);
  });
})();
<\/script>`;

            const patchedHtml = rawHtml.includes('<head>')
                ? rawHtml.replace('<head>', '<head>' + readonlyScript)
                : (readonlyScript + rawHtml);

            document.body.classList.add('viewing-other-profile'); const _ff = document.querySelector('.fixed-footer'); if (_ff) _ff.style.display = 'none';
            overlay.dataset.activeAuthorId = String(authorId || '');
            workerProfileFrame.dataset.readonlyMode = 'true';
            workerProfileFrame.srcdoc = patchedHtml;
            overlay.style.display = 'block';
        };

        window.openAuthorProfileFromPost = function (postCard) {
            if (!postCard) return;

            const h4El = postCard.querySelector('.post-author-info h4');
            const spanHandle = h4El?.querySelector('span')?.textContent || '';
            const fullH4 = String(h4El?.textContent || '').trim();
            const displayName = spanHandle ? fullH4.replace(spanHandle, '').trim() : fullH4;
            const authorId = String(postCard.dataset.authorId || postCard.dataset.userId || '').trim();
            const authorHandle = normalizeAuthorToken(postCard.dataset.authorUsername || spanHandle || displayName);
            const authorAccountType = String(postCard.dataset.authorAccountType || 'personal').toLowerCase();

            if (typeof window.__maybePromptOwnAccount === 'function' && window.__maybePromptOwnAccount(authorId, authorHandle, () => window.openAuthorProfileFromPost(postCard))) {
                return;
            }
            setHomeFeedFloatingActionsVisible(false);
            if (authorHandle && typeof window.setInfinityProfileUrl === 'function') window.setInfinityProfileUrl(authorHandle);
            const handleLabel = spanHandle ? spanHandle.trim() : (authorHandle ? '∞' + authorHandle : '∞user');

            // 1. WORK ACCOUNT (creator) -> open exact Work Profile in read-only mode
            if (authorAccountType === 'creator' && authorId) {
                window.__lastReadonlyWorkerUsername = authorHandle || '';
                window.openReadOnlyWorkerProfile(authorId);
                return;
            }

            // 2. STUDENT ACCOUNT -> open exact Student Profile in read-only mode
            if (authorAccountType === 'student' && authorId && typeof window.openReadOnlyStudentProfile === 'function') {
                void window.openReadOnlyStudentProfile(authorId, {
                    displayName,
                    handleLabel,
                    avatarUrl: String(postCard.dataset.authorAvatar || '').trim(),
                });
                return;
            }

            const overlay = document.getElementById('authorProfileOverlay');
            const nameEl = document.getElementById('apAuthorName');
            const handleEl = document.getElementById('apAuthorHandle');
            const infoNameEl = document.getElementById('apInfoName');
            const infoHandleEl = document.getElementById('apInfoHandle');
            const likesEl = document.getElementById('apLikesCount');
            const repostsEl = document.getElementById('apRepostsCount');
            const commentsEl = document.getElementById('apCommentsCount');
            const feedEl = document.getElementById('apPostsFeed');
            const tabInfoBtn = document.getElementById('apTabInfo');
            const tabFeedBtn = document.getElementById('apTabFeed');
            if (!overlay || !feedEl) return;
            overlay.dataset.activeAuthorId = authorId || '';

            if (nameEl) nameEl.innerHTML = escapeHtml(displayName || 'User') + ' <i class="fa-solid fa-circle-check verified-badge"></i>';
            if (handleEl) handleEl.textContent = handleLabel;
            const apAvatarImg = document.getElementById('apAuthorAvatarImg');
            if (apAvatarImg) {
                const cachedAvatar = String(postCard.dataset.authorAvatar || '').trim();
                if (cachedAvatar) {
                    apAvatarImg.src = cachedAvatar;
                    apAvatarImg.style.display = 'block';
                } else {
                    apAvatarImg.removeAttribute('src');
                    apAvatarImg.style.display = 'none';
                }
                if (authorId && UUID_REGEX.test(authorId)) {
                    if (typeof window.applyProfileContactToDom === 'function') {
                    window.applyProfileContactToDom({}, ['apFeedSection']);
                }
                if (authorId && UUID_REGEX.test(authorId)) {
                    fetch('/api/profile/contact?user_id=' + encodeURIComponent(authorId), { credentials: 'include', cache: 'no-store' })
                        .then(r => r.ok ? r.json() : null)
                        .then(j => {
                            if (j?.success && j.data && typeof window.applyProfileContactToDom === 'function') {
                                window.applyProfileContactToDom(j.data, ['apFeedSection']);
                            }
                        })
                        .catch(() => {});
                }
                fetch('/api/profile/avatar?user_id=' + encodeURIComponent(authorId), { credentials: 'include', cache: 'no-store' })
                        .then(r => r.ok ? r.json() : null)
                        .then(j => {
                            if (j?.success && j.data?.avatar_url) {
                                apAvatarImg.src = j.data.avatar_url;
                                apAvatarImg.style.display = 'block';
                            }
                        })
                        .catch(() => {});
                }
            }
            if (infoNameEl) infoNameEl.innerHTML = escapeHtml(displayName || 'User') + ' <i class="fa-solid fa-circle-check verified-badge"></i>';
            if (infoHandleEl) infoHandleEl.textContent = handleLabel;

            const allCards = Array.from(document.querySelectorAll('#socialFeed .social-post-card'));
            const matching = allCards.filter(card => {
                const cId = String(card.dataset.authorId || card.dataset.userId || '').trim();
                if (authorId && cId && cId === authorId) return true;
                const ch4 = card.querySelector('.post-author-info h4');
                const cSpan = ch4?.querySelector('span')?.textContent || '';
                const cFull = String(ch4?.textContent || '').trim();
                const cName = cSpan ? cFull.replace(cSpan, '').trim() : cFull;
                const cHandle = normalizeAuthorToken(card.dataset.authorUsername || cSpan || cName);
                return Boolean(authorHandle && cHandle && cHandle === authorHandle);
            });

            let totalLikes = 0;
            let totalComments = 0;
            let totalReposts = 0;
            feedEl.innerHTML = '';
            matching.forEach(card => {
                const clone = card.cloneNode(true);
                clone.style.display = 'flex';
                clone.querySelectorAll('[contenteditable]').forEach(el => el.removeAttribute('contenteditable'));
                clone.querySelectorAll('.profile-feed-media-editor, .profile-feed-text-actions').forEach(el => el.remove());
                feedEl.appendChild(clone);

                const counts = card.querySelectorAll('.post-actions .action-btn .action-count');
                if (counts[0]) totalLikes += parseActionCount(counts[0].textContent);
                if (counts[1]) totalComments += parseActionCount(counts[1].textContent);
                if (counts[2]) totalReposts += parseActionCount(counts[2].textContent);
            });

            if (likesEl) likesEl.textContent = formatCommentCount(totalLikes);
            if (commentsEl) commentsEl.textContent = formatCommentCount(totalComments);
            if (repostsEl) repostsEl.textContent = formatCommentCount(totalReposts);
            const apSupportBtn = document.getElementById('apSupportBtn');
            if (apSupportBtn) {
                const targetAuthor = (displayName || authorHandle || '').trim();
                apSupportBtn.dataset.author = targetAuthor;
                if (typeof window.syncSupportButtonElement === 'function') {
                    window.syncSupportButtonElement(apSupportBtn);
                }
                if (typeof window.syncTargetSupportsFromDatabase === 'function') {
                    void window.syncTargetSupportsFromDatabase();
                }
            }

            // 2. BUSINESS ACCOUNT -> show INFO + FEED tabs (read-only)
            // 3. USER ACCOUNT (personal) -> show only User Profile FEED (hide INFO tab)
            const isBusiness = authorAccountType === 'business';
            if (tabInfoBtn) tabInfoBtn.style.display = isBusiness ? '' : 'none';
            if (tabFeedBtn) tabFeedBtn.style.display = isBusiness ? '' : 'none';
            const apFeedInfoSec = document.querySelector('#apFeedSection > .profile-info-section');
            if (apFeedInfoSec) apFeedInfoSec.style.display = 'none';

            const apInfoSec = document.getElementById('apInfoSection');
            const srcInfoSec = document.getElementById('userInfoSection');
            if (isBusiness && apInfoSec && srcInfoSec) {
                apInfoSec.innerHTML = '';
                apInfoSec.style.padding = '0';
                const infoClone = srcInfoSec.cloneNode(true);
                infoClone.style.display = 'block';
                infoClone.querySelectorAll('[onclick*="openBusinessEditor"], .business-profile-banner-edit-btn, .business-profile-header-edit-btn, .business-edit-btn, [data-edit-only="true"]').forEach(el => el.remove());
                infoClone.querySelectorAll('[contenteditable]').forEach(el => el.removeAttribute('contenteditable'));
                const cloneNameEl = infoClone.querySelector('#display-prof-name');
                const cloneUsernameEl = infoClone.querySelector('#display-prof-username');
                if (cloneUsernameEl) cloneUsernameEl.textContent = handleLabel || '∞username';
                const cloneTaglineEl = infoClone.querySelector('#display-prof-tagline');
                const cloneAboutEl = infoClone.querySelector('#display-prof-about');
                const cloneOwnerEl = infoClone.querySelector('#display-prof-owner');
                const cloneOrderBox = infoClone.querySelector('#order-received-box')?.closest('.business-info-card');
                if (cloneOrderBox) cloneOrderBox.remove();

                infoClone.querySelectorAll('[id]').forEach(el => {
                    el.dataset.origId = el.id;
                    el.removeAttribute('id');
                });
                if (cloneNameEl) cloneNameEl.textContent = displayName || (authorHandle ? '∞' + authorHandle : 'Profile');
                if (cloneTaglineEl) cloneTaglineEl.textContent = handleLabel;
                const cloneAvatarWrap = infoClone.querySelector('.profile-feed-avatar-wrap');
                if (cloneAvatarWrap) {
                    cloneAvatarWrap.classList.add('readonly');
                    cloneAvatarWrap.removeAttribute('title');
                    cloneAvatarWrap.querySelectorAll('.profile-feed-avatar-badge, input[type="file"]').forEach(el => el.remove());
                }
                const cloneAvatarImg = infoClone.querySelector('[data-feed-avatar-img]');
                if (cloneAvatarImg) {
                    const avSrc = String(postCard.dataset.authorAvatar || '').trim();
                    if (avSrc) { cloneAvatarImg.src = avSrc; cloneAvatarImg.style.display = 'block'; }
                    else { cloneAvatarImg.removeAttribute('src'); cloneAvatarImg.style.display = 'none'; }
                }
                const cloneContactRow = infoClone.querySelector('.profile-contact-icons-row');
                if (cloneContactRow) cloneContactRow.dataset.readonly = 'true';
                const cloneSwitcher = infoClone.querySelector('.account-switcher-trigger');
                if (cloneSwitcher) {
                    const supWrap = document.createElement('div');
                    supWrap.className = 'stat-item';
                    supWrap.style.cssText = 'display:flex;align-items:center;justify-content:center;';
                    const supBtn = document.createElement('button');
                    supBtn.type = 'button';
                    supBtn.className = 'follow-btn';
                    supBtn.textContent = '+ SUPPORT';
                    supBtn.style.cssText = 'padding:6px 12px;border-radius:16px;font-size:0.75rem;font-weight:700;cursor:pointer;';
                    supBtn.dataset.author = displayName || authorHandle || '';
                    supBtn.setAttribute('onclick', 'toggleFollow(this)');
                    supWrap.appendChild(supBtn);
                    cloneSwitcher.replaceWith(supWrap);
                    if (typeof window.syncSupportButtonElement === 'function') {
                        window.syncSupportButtonElement(supBtn);
                    }
                }
                if (cloneAboutEl) cloneAboutEl.textContent = 'No business description added yet.';
                if (cloneOwnerEl) cloneOwnerEl.textContent = 'No owner details added yet.';

                // Wire Home / Staff / Info footer tabs inside cloned INFO view
                const homeContent = infoClone.querySelector('.business-profile-content-body');
                const staffSec = infoClone.querySelector('[data-orig-id="businessStaffSection"]');
                let allItemsSec = infoClone.querySelector('[data-orig-id="businessAllItemsSection"]');
                if (!allItemsSec && homeContent) {
                    allItemsSec = document.createElement('div');
                    allItemsSec.dataset.origId = 'businessAllItemsSection';
                    allItemsSec.style.display = 'none';
                    homeContent.appendChild(allItemsSec);
                }
                const btnHome = infoClone.querySelector('[data-orig-id="btn-business-home"]');
                const btnStaff = infoClone.querySelector('[data-orig-id="btn-business-staff"]');
                const btnInfo = infoClone.querySelector('[data-orig-id="btn-business-info"]');
                const btnServices = infoClone.querySelector('[data-orig-id="btn-business-services"]');
                const btnVacancies = infoClone.querySelector('[data-orig-id="btn-business-vacancies"]');

                const switchClonedBizTab = (tabName) => {
                    [btnHome, btnStaff, btnInfo, btnServices, btnVacancies].forEach(b => { if (b) b.classList.remove('active'); });
                    if (homeContent) {
                        homeContent.style.display = tabName === 'home' ? 'block' : 'none';
                        homeContent.querySelectorAll('.business-info-card').forEach(c => {
                            c.style.display = tabName === 'home' ? 'block' : 'none';
                        });
                    }
                    if (staffSec) staffSec.style.display = tabName === 'staff' ? 'block' : 'none';
                    if (allItemsSec) allItemsSec.style.display = tabName === 'info' ? 'block' : 'none';
                    if (tabName === 'home' && btnHome) btnHome.classList.add('active');
                    if (tabName === 'staff' && btnStaff) btnStaff.classList.add('active');
                    if (tabName === 'info' && btnInfo) btnInfo.classList.add('active');
                    const apInfoEl = document.getElementById('apInfoSection');
                    if (apInfoEl) apInfoEl.scrollTop = 0;
                };
                window.__activeClonedBizTabSwitch = switchClonedBizTab;

                [btnHome, btnStaff, btnInfo, btnServices, btnVacancies].forEach(b => { if (b) b.removeAttribute('onclick'); });
                if (btnHome) btnHome.addEventListener('click', () => switchClonedBizTab('home'));
                if (btnStaff) btnStaff.addEventListener('click', () => switchClonedBizTab('staff'));
                if (btnInfo) btnInfo.addEventListener('click', () => { openAllInfoHub({ userId: authorId, readonly: true, initialTab: 'info-view-all' }); });
                if (btnServices) btnServices.addEventListener('click', () => { openAllInfoHub({ userId: authorId, readonly: true, initialTab: 'info-view-services' }); });
                if (btnVacancies) btnVacancies.addEventListener('click', () => { openAllInfoHub({ userId: authorId, readonly: true, initialTab: 'info-view-vacancies' }); });

                apInfoSec.appendChild(infoClone);

                // Reset cloned sections before populating from DB for this specific author
                const rstList = infoClone.querySelector('[data-orig-id="listings-display"]');
                const rstDeliv = infoClone.querySelector('[data-orig-id="delivery-display"]');
                const rstSoc = infoClone.querySelector('[data-orig-id="social-display"]');
                const rstRev = infoClone.querySelector('[data-orig-id="reviews-display"]');
                const rstStaff = infoClone.querySelector('[data-orig-id="staff-roles-container"]');
                if (rstList) rstList.innerHTML = '<div style="color:#888;font-size:12px;">No listings added.</div>';
                if (rstDeliv) rstDeliv.innerHTML = '<div style="color:#888;font-size:12px;">No delivery locations added.</div>';
                if (rstSoc) rstSoc.innerHTML = '<div style="color:#888;font-size:12px;">No social links added.</div>';
                if (rstRev) rstRev.innerHTML = '';
                if (rstStaff) rstStaff.innerHTML = '<div style="color:#888;font-size:12px;">No staff roles added.</div>';

                if (authorId && UUID_REGEX.test(authorId)) {
                    Promise.all([
                        fetch('/api/business/profile?user_id=' + encodeURIComponent(authorId), { credentials: 'include', cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null),
                        fetch('/api/business/catalog?user_id=' + encodeURIComponent(authorId), { credentials: 'include', cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null)
                    ]).then(([profJson, catJson]) => {
                        const prof = profJson?.success ? profJson.data : null;
                        if (prof) {
                            const nEl = infoClone.querySelector('[data-orig-id="display-prof-name"]');
                            const tEl = infoClone.querySelector('[data-orig-id="display-prof-tagline"]');
                            const bEl = infoClone.querySelector('[data-orig-id="display-profile-banner-img"]');
                            const aEl = infoClone.querySelector('[data-orig-id="display-prof-about"]');
                            const oEl = infoClone.querySelector('[data-orig-id="display-prof-owner"]');
                            const hrsEl = infoClone.querySelector('[data-orig-id="display-prof-hours"]');
                            if (nEl && prof.business_name) nEl.textContent = prof.business_name;
                            if (tEl && prof.tagline) tEl.textContent = prof.tagline;
                            if (bEl && prof.banner_url) bEl.src = prof.banner_url;
                            if (aEl && prof.about_business) aEl.textContent = prof.about_business;
                            if (oEl && prof.about_owner) oEl.textContent = prof.about_owner;
                            const bizAvEl = infoClone.querySelector('[data-orig-id="display-prof-avatar"]');
                            if (bizAvEl) bizAvEl.textContent = prof.business_avatar || 'Not provided';
                            const phEl = infoClone.querySelector('[data-orig-id="display-prof-phone"]');
                            const locEl = infoClone.querySelector('[data-orig-id="display-prof-location"]');
                            const regEl = infoClone.querySelector('[data-orig-id="display-prof-region"]');
                            const mailEl = infoClone.querySelector('[data-orig-id="display-prof-mail"]');
                            if (phEl) phEl.textContent = prof.phone_number || 'Not provided';
                            if (locEl) locEl.textContent = prof.location || 'Not provided';
                            if (regEl) regEl.textContent = prof.area_of_region || 'Not provided';
                            if (mailEl) mailEl.textContent = prof.mail || 'Not provided';
                            const cP = infoClone.querySelector('[data-contact-kind="phone"]');
                            const cE = infoClone.querySelector('[data-contact-kind="email"]');
                            const cL = infoClone.querySelector('[data-contact-kind="location"]');
                            if (cP && !cP.dataset.contactValue && prof.phone_number) { cP.dataset.contactValue = prof.phone_number; cP.classList.remove('empty-readonly'); }
                            if (cE && !cE.dataset.contactValue && prof.mail) { cE.dataset.contactValue = prof.mail; cE.classList.remove('empty-readonly'); }
                            if (cL && !cL.dataset.contactValue && prof.location) { cL.dataset.contactValue = prof.location; cL.classList.remove('empty-readonly'); }
                            if (hrsEl && (prof.working_hours_weekday || prof.working_hours_sunday)) {
                                hrsEl.innerHTML = '<b style="color:#fff;">Monday – Saturday:</b> ' + escapeHtml(prof.working_hours_weekday || '8:00 AM – 9:00 PM') + '<br><b style="color:#fff;">Sunday:</b> ' + escapeHtml(prof.working_hours_sunday || '9:00 AM – 2:00 PM');
                            }
                            if (rstList && Array.isArray(prof.listings) && prof.listings.length > 0) {
                                rstList.innerHTML = prof.listings.map(l => '<a href="' + escapeHtml(l.url || '#') + '" target="_blank" rel="noopener noreferrer" class="business-listing-chip" style="display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:8px;background:#161b22;border:1px solid #2b323b;color:#39e8f4;text-decoration:none;font-size:12px;margin:4px 4px 0 0;">' + escapeHtml(l.name || l.url || 'Link') + '</a>').join('');
                            }
                            if (rstDeliv && Array.isArray(prof.delivery_places) && prof.delivery_places.length > 0) {
                                rstDeliv.innerHTML = prof.delivery_places.map(p => '<span style="display:inline-block;padding:5px 10px;border-radius:14px;background:#161b22;border:1px solid #2b323b;color:#e9edef;font-size:12px;margin:4px 4px 0 0;">' + escapeHtml(p) + '</span>').join('');
                            }
                            if (rstSoc && Array.isArray(prof.social_links) && prof.social_links.length > 0) {
                                rstSoc.innerHTML = prof.social_links.map(s => '<a href="' + escapeHtml(s.url || '#') + '" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:8px;background:#161b22;border:1px solid #2b323b;color:#00ff66;text-decoration:none;font-size:12px;margin:4px 4px 0 0;">' + escapeHtml(s.name || s.url || 'Link') + '</a>').join('');
                            }
                            if (rstStaff && Array.isArray(prof.staff_roles) && prof.staff_roles.length > 0) {
                                rstStaff.innerHTML = prof.staff_roles.map(st => '<div class="business-staff-role-card"><div class="business-staff-avatar">' + escapeHtml((String(st.name || 'S').charAt(0) || 'S').toUpperCase()) + '</div><div class="business-staff-info"><div class="business-staff-name">' + escapeHtml(st.name || '') + '</div><div class="business-staff-role-title">' + escapeHtml(st.role || '') + '</div></div><div class="business-staff-actions"><span class="business-staff-count-badge">' + escapeHtml(st.count || '1') + '</span></div></div>').join('');
                            }
                            if (rstRev && Array.isArray(prof.reviews) && prof.reviews.length > 0) {
                                rstRev.innerHTML = prof.reviews.map(rv => '<div style="padding:8px 0;border-bottom:1px solid #22262c;"><strong style="color:#fff;font-size:13px;">' + escapeHtml(rv.name || 'Customer') + '</strong><div style="color:#ccc;font-size:12px;margin-top:2px;">' + escapeHtml(rv.text || '') + '</div></div>').join('');
                            }
                        }
                        const catItems = (catJson?.success && Array.isArray(catJson.data)) ? catJson.data : [];
                        if (allItemsSec) {
                            allItemsSec.innerHTML = catItems.length > 0
                                ? ('<div style="padding:4px 0;"><div style="font-size:13px;font-weight:700;color:#00f0ff;margin-bottom:10px;">Products, Services &amp; Vacancies (' + catItems.length + ')</div>' +
                                   '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;">' +
                                   catItems.map(it => '<div style="background:#161920;border:1px solid #2a2f3a;border-radius:10px;overflow:hidden;"><img src="' + escapeHtml(it.image_url || 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=500&q=80') + '" alt="" style="width:100%;height:90px;object-fit:cover;"><div style="padding:8px;"><div style="font-size:10px;color:#00f0ff;text-transform:uppercase;">' + escapeHtml(it.item_type || '') + '</div><div style="font-size:12px;font-weight:700;color:#fff;margin-top:2px;">' + escapeHtml(it.title || '') + '</div><div style="font-size:11px;color:#aaa;margin-top:2px;">' + escapeHtml(it.subtitle || '') + '</div></div></div>').join('') +
                                   '</div></div>')
                                : '<div style="padding:24px 12px;text-align:center;color:#888;font-size:13px;">No products, services, or vacancies added yet.</div>';
                        }
                    });
                }
            } else if (apInfoSec) {
                apInfoSec.innerHTML = '';
            }

            window.switchAuthorProfileTab(isBusiness ? 'info' : 'feed');
            overlay.querySelectorAll('.profile-tab-btn').forEach((b, i) => {
                b.classList.toggle('active', i === 0);
            });
            feedEl.classList.remove('matrix-grid');
            if (typeof window.syncProfileFeedEmptyState === 'function') {
                window.syncProfileFeedEmptyState(feedEl, 'all', true);
            }

            if (authorId && UUID_REGEX.test(authorId)) {
                fetch('/api/posts/feed?feed_type=author&author_id=' + encodeURIComponent(authorId) + '&limit=all', { credentials: 'include', cache: 'no-store' })
                    .then(r => r.ok ? r.json() : null)
                    .then(j => {
                        if (!j?.success || !Array.isArray(j.data) || j.data.length === 0) return;
                        let dbLikes = 0, dbComments = 0, dbReposts = 0;
                        feedEl.innerHTML = '';
                        j.data.forEach(p => {
                            const c = buildDbPostCard(p);
                            c.querySelectorAll('[contenteditable]').forEach(el => el.removeAttribute('contenteditable'));
                            feedEl.appendChild(c);
                            dbLikes += Number(p.like_count || 0);
                            dbComments += Number(p.comment_count || 0);
                            dbReposts += Number(p.repost_count || 0);
                        });
                        if (likesEl) likesEl.textContent = formatCommentCount(dbLikes);
                        if (commentsEl) commentsEl.textContent = formatCommentCount(dbComments);
                        if (repostsEl) repostsEl.textContent = formatCommentCount(dbReposts);
                        if (typeof window.syncProfileFeedEmptyState === 'function') {
                            const curTab = window.getActiveProfileFeedTab('#apFeedSection');
                            const curBtn = overlay.querySelector('.profile-tab-btn.active');
                            if (curTab !== 'all' && typeof window.filterAuthorProfileTab === 'function') {
                                window.filterAuthorProfileTab(curTab, curBtn);
                            } else {
                                window.syncProfileFeedEmptyState(feedEl, curTab, true);
                            }
                        }
                    })
                    .catch(() => {});
            }

            overlay.style.display = 'flex';
            overlay.scrollTop = 0;
        };

        window.closeAuthorProfilePage = function () {
            const overlay = document.getElementById('authorProfileOverlay');
            if (overlay) overlay.style.display = 'none';
            if (typeof window.resetInfinityUrlToHome === 'function') window.resetInfinityUrlToHome();
            document.body.classList.remove('viewing-other-profile'); const _ff = document.querySelector('.fixed-footer'); if (_ff) _ff.style.display = 'flex';
            const homeBtn = document.querySelectorAll('.fixed-footer .footer-item')[2];
            if (homeBtn && homeBtn.classList.contains('active')) {
                setHomeFeedFloatingActionsVisible(true);
            }
        };

        window.filterAuthorProfileTab = function (type, btnEl) {
            const overlay = document.getElementById('authorProfileOverlay');
            const feedEl = document.getElementById('apPostsFeed');
            if (!overlay || !feedEl) return;
            overlay.querySelectorAll('.profile-tab-btn').forEach(b => b.classList.remove('active'));
            if (btnEl) btnEl.classList.add('active');
            feedEl.classList.toggle('matrix-grid', type !== 'all');
            feedEl.querySelectorAll('.social-post-card').forEach(card => {
                const matches = type === 'all' || (typeof postCardMatchesType === 'function' ? postCardMatchesType(card, type) : (card.dataset.type || 'text') === type);
                card.style.display = matches ? 'flex' : 'none';
            });
            if (typeof bindMatrixClickHandlers === 'function') bindMatrixClickHandlers(feedEl);
            if (typeof window.syncProfileFeedEmptyState === 'function') {
                window.syncProfileFeedEmptyState(feedEl, type, true);
            }
        };

        window.closeFloatingUserProfileHeader = function () {
            const modal = document.getElementById('userProfileHeaderModal');
            if (modal) modal.style.display = 'none';
        };

        window.openFloatingUserProfileHeader = function (mode) {
            const modal = document.getElementById('userProfileHeaderModal');
            const body = document.getElementById('userProfileHeaderModalBody');
            if (!modal || !body) return;
            const srcSection = mode === 'visitor'
                ? document.querySelector('#visitorActivitySection .profile-info-section')
                : document.querySelector('#apFeedSection > .profile-info-section');
            if (!srcSection) return;
            body.innerHTML = '';
            const clone = srcSection.cloneNode(true);
            clone.style.display = 'block';
            clone.style.padding = '0';
            clone.querySelectorAll('[id]').forEach(el => {
                el.dataset.origId = el.id;
                el.removeAttribute('id');
            });
            if (mode === 'visitor') {
                const fileInput = clone.querySelector('input[type="file"]');
                if (fileInput) {
                    fileInput.setAttribute('onchange', 'window.handleProfileFeedAvatarUpload(this)');
                }
                clone.querySelectorAll('[data-contact-kind]').forEach(btn => {
                    const kind = btn.dataset.contactKind;
                    btn.onclick = () => {
                        window.closeFloatingUserProfileHeader();
                        const origBtn = srcSection.querySelector('[data-contact-kind="' + kind + '"]');
                        window.handleProfileContactIconClick(kind, origBtn || btn);
                    };
                });
            }
            const supBtn = clone.querySelector('.follow-btn');
            if (supBtn && typeof window.syncSupportButtonElement === 'function') {
                window.syncSupportButtonElement(supBtn);
            }
            body.appendChild(clone);
            modal.style.display = 'flex';
        };

        document.addEventListener('click', (e) => {
            const target = e.target;
            if (!(target instanceof Element)) return;
            const postAvatar = target.closest('.social-post-card .post-avatar');
            if (postAvatar && target.closest('#visitorFeed')) {
                e.stopPropagation();
                window.openFloatingUserProfileHeader('visitor');
                return;
            }
            if (postAvatar && target.closest('#apPostsFeed')) {
                e.stopPropagation();
                window.openFloatingUserProfileHeader('author');
                return;
            }
            if (target.closest('.post-username-info-btn, .post-username-reveal')) return;
            const avatarOrAuthor = target.closest('.social-post-card .post-avatar, .social-post-card .post-author-info');
            if (!avatarOrAuthor) return;
            if (target.closest('#authorProfileOverlay') || target.closest('#messageFloaterFeed')) return;
            const card = avatarOrAuthor.closest('.social-post-card');
            if (card) {
                e.stopPropagation();
                window.openAuthorProfileFromPost(card);
            }
        });

        /* === SHARE TO ACCOUNTS PAGE (FROM SHARE TO ALL) === */
        let selectedShareAccounts = new Map();
        let shareAccountsTimer = null;

        function highlightSharePrefix(text, query) {
            const safeText = escapeHtml(text || '');
            const q = String(query || '').trim().replace(/^@+/, '');
            if (!q) return safeText;
            const idx = String(text || '').toLowerCase().indexOf(q.toLowerCase());
            if (idx === -1) return safeText;
            return escapeHtml(text.slice(0, idx)) +
                '<span style="color:#00a884;font-weight:700;">' + escapeHtml(text.slice(idx, idx + q.length)) + '</span>' +
                escapeHtml(text.slice(idx + q.length));
        }

        async function loadShareAccountsResults(query) {
            const listEl = document.getElementById('saAccountsList');
            if (!listEl) return;
            const identity = typeof getActiveAccountIdentity === 'function' ? getActiveAccountIdentity() : null;
            try {
                const url = '/api/teams/search-users?q=' + encodeURIComponent(query || '') +
                    (identity?.id ? ('&viewer_id=' + encodeURIComponent(identity.id)) : '');
                const res = await fetch(url, { credentials: 'include', cache: 'no-store' });
                const json = await res.json();
                const users = (res.ok && json?.success && Array.isArray(json.data)) ? json.data : [];
                if (users.length === 0) {
                    listEl.innerHTML = '<div style="padding:18px 16px; color:#888; font-size:13px;">No accounts found.</div>';
                    return;
                }
                listEl.innerHTML = '';
                users.forEach(u => {
                    const isSelected = selectedShareAccounts.has(u.id);
                    const row = document.createElement('div');
                    row.style.cssText = 'display:flex; align-items:center; justify-content:space-between; padding:11px 16px; border-bottom:1px solid #1d2024; cursor:pointer;';
                    const avatar = u.avatar_url || 'https://cdn-icons-png.flaticon.com/512/149/149071.png';
                    row.innerHTML =
                        '<div style="display:flex; align-items:center; gap:12px; min-width:0; flex:1;">' +
                            '<img src="' + escapeHtml(avatar) + '" alt="" style="width:42px; height:42px; border-radius:50%; object-fit:cover; background:#2a2d32; flex-shrink:0;" />' +
                            '<div style="min-width:0;">' +
                                '<div style="font-size:15px; color:#e9edef; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">' + highlightSharePrefix(u.username || u.display_name, query) + '</div>' +
                                '<div style="font-size:12px; color:#8696a0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">' + escapeHtml(u.display_name || '') + '</div>' +
                            '</div>' +
                        '</div>' +
                        '<div style="width:22px; height:22px; border-radius:50%; border:2px solid ' + (isSelected ? '#00a884' : '#667781') + '; background:' + (isSelected ? '#00a884' : 'transparent') + '; display:flex; align-items:center; justify-content:center; color:#111b21; font-size:12px; font-weight:700; flex-shrink:0;">' + (isSelected ? '✓' : '') + '</div>';
                    row.onclick = () => {
                        if (selectedShareAccounts.has(u.id)) {
                            selectedShareAccounts.delete(u.id);
                        } else {
                            selectedShareAccounts.set(u.id, u);
                        }
                        loadShareAccountsResults(document.getElementById('saSearchInput')?.value || '');
                    };
                    listEl.appendChild(row);
                });
            } catch {
                listEl.innerHTML = '<div style="padding:18px 16px; color:#888; font-size:13px;">Failed to load accounts.</div>';
            }
        }

        window.openShareToAccountsPage = function () {
            if (!requireRegistrationForPostAction()) return;
            closeShareModal();
            const overlay = document.getElementById('shareAccountsOverlay');
            const input = document.getElementById('saSearchInput');
            if (!overlay) return;
            selectedShareAccounts.clear();
            if (input) input.value = '';
            overlay.style.display = 'flex';
            overlay.scrollTop = 0;
            loadShareAccountsResults('');
            if (input) input.focus();
        };

        window.closeShareToAccountsPage = function () {
            const overlay = document.getElementById('shareAccountsOverlay');
            if (overlay) overlay.style.display = 'none';
        };

        window.onShareAccountsSearchInput = function (val) {
            if (shareAccountsTimer) clearTimeout(shareAccountsTimer);
            shareAccountsTimer = loadShareAccountsResults(val);
        };

        window.clearShareAccountsSearch = function () {
            const input = document.getElementById('saSearchInput');
            if (input) {
                input.value = '';
                input.focus();
            }
            loadShareAccountsResults('');
        };

        window.submitShareToAccounts = async function () {
            if (selectedShareAccounts.size === 0) {
                alert('Please select at least 1 account to share.');
                return;
            }
            const identity = typeof getActiveAccountIdentity === 'function' ? getActiveAccountIdentity() : null;
            if (!identity || !identity.id) return;

            const btn = document.getElementById('saSendBtn');
            if (btn) btn.disabled = true;

            const postCard = activeShareButton?.closest('.social-post-card');
            const author = (postCard?.querySelector('.post-author-info h4')?.textContent || 'Post').trim();
            const text = (postCard?.querySelector('.post-text')?.textContent || '').trim();
            const mediaSrc = postCard?.querySelector('.post-media-container img')?.src ||
                postCard?.querySelector('.post-media-container video')?.src ||
                postCard?.querySelector('.post-media-container audio')?.src ||
                postCard?.querySelector('.post-media-container a[href]')?.href || '';

            const sharePostId = postCard?.dataset?.postId || ''; const sharePostPath = (sharePostId && UUID_REGEX.test(sharePostId) && typeof window.buildInfinityPostUrlPath === 'function') ? window.buildInfinityPostUrlPath(sharePostId, postCard) : (sharePostId && UUID_REGEX.test(sharePostId) ? '/' + encodeURIComponent(sharePostId) : ''); const sharePostUrl = sharePostPath ? (window.location.origin + sharePostPath) : ''; const shareMessage = ['Shared post from ' + author, text, sharePostUrl, mediaSrc].filter(Boolean).join('\n');

            try {
                await Promise.all(
                    Array.from(selectedShareAccounts.keys()).map(peerId =>
                        fetch('/api/direct-messages/' + encodeURIComponent(peerId), {
                            method: 'POST',
                            credentials: 'include',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ content: shareMessage, sender_id: identity.id })
                        })
                    )
                );
                selectedShareAccounts.clear();
                window.closeShareToAccountsPage();
                alert('Shared to selected accounts!');
            } catch {
                alert('Failed to share to some accounts.');
            } finally {
                if (btn) btn.disabled = false;
            }
        };




    let cachedStudentProfile = null;
    let cachedStudentInfoPosts = {};

    function getActiveStudentUserId() {
        try {
            const sessions = JSON.parse(localStorage.getItem('infinityAccountSessions') || '{}') || {};
            if (sessions.student && sessions.student.profile && sessions.student.profile.id) {
                return String(sessions.student.profile.id).trim();
            }
            const userData = JSON.parse(localStorage.getItem('userData') || 'null');
            if (userData && userData.profile && userData.profile.id) {
                return String(userData.profile.id).trim();
            }
            if (userData && userData.user && userData.user.id) {
                return String(userData.user.id).trim();
            }
        } catch {}
        return '';
    }

    function getStudentCacheKeys() {
        const uid = getActiveStudentUserId();
        return {
            profileKey: uid ? 'infinityStudentProfile_' + uid : 'infinityStudentProfile',
            postsKey: uid ? 'infinityStudentInfoPosts_' + uid : 'infinityStudentInfoPosts',
        };
    }

    function saveStudentProfileCache(data) {
        if (!data || typeof data !== 'object') return;
        try {
            const { profileKey } = getStudentCacheKeys();
            localStorage.setItem(profileKey, JSON.stringify(data));
        } catch {}
    }

    function saveStudentInfoPostsCache(map) {
        if (!map || typeof map !== 'object') return;
        try {
            const { postsKey } = getStudentCacheKeys();
            localStorage.setItem(postsKey, JSON.stringify(map));
        } catch {}
    }

    function loadStudentCaches() {
        try {
            const { profileKey, postsKey } = getStudentCacheKeys();
            const rawProf = localStorage.getItem(profileKey);
            const rawPosts = localStorage.getItem(postsKey);
            return {
                profile: rawProf ? JSON.parse(rawProf) : null,
                postsMap: rawPosts ? JSON.parse(rawPosts) : null,
            };
        } catch {
            return { profile: null, postsMap: null };
        }
    }

    function getStudentCardBySectionKey(sectionKey) {
        if (!sectionKey) return null;
        if (sectionKey === 'describe_yourself') return document.getElementById('spInfoPostCard');
        if (sectionKey === 'resume') return document.getElementById('spResumePostCard');
        if (sectionKey === 'certifications_url') return document.getElementById('spCertificationsPostCard');
        if (sectionKey === 'tagged_friends') return document.getElementById('spTagFriendsPostCard');
        if (sectionKey === 'tagged_teachers') return document.getElementById('spTagTeachersPostCard');
        const secEl = document.querySelector('[data-sp-section-key="' + sectionKey + '"]');
        return secEl ? secEl.closest('.social-post-card') : null;
    }

    function setStudentCardSaveState(cardOrEl, state) {
        const card = cardOrEl?.closest ? cardOrEl.closest('.social-post-card') : cardOrEl;
        if (!card) return;
        const btn = card.querySelector('.sp-card-save-btn');
        if (!btn) return;
        btn.style.display = 'none';
        return;
        if (btn._spHideTimer) {
            clearTimeout(btn._spHideTimer);
            btn._spHideTimer = null;
        }
        if (state === 'hidden') {
            btn.style.display = 'none';
            btn.dataset.saveState = 'saved';
            btn.disabled = false;
        } else if (state === 'saved') {
            btn.style.display = 'inline-block';
            btn.textContent = 'SAVED ✓';
            btn.style.background = 'linear-gradient(180deg, #22c55e 0%, #15803d 100%)';
            btn.style.boxShadow = '0 2px 10px rgba(34, 197, 94, 0.35)';
            btn.dataset.saveState = 'saved';
            btn.disabled = false;
            btn._spHideTimer = setTimeout(() => {
                if (btn.dataset.saveState === 'saved') {
                    btn.style.display = 'none';
                }
            }, 2000);
        } else if (state === 'saving') {
            btn.style.display = 'inline-block';
            btn.textContent = 'SAVING...';
            btn.disabled = true;
        } else if (state === 'failed') {
            btn.style.display = 'inline-block';
            btn.textContent = 'FAILED';
            btn.style.background = 'linear-gradient(180deg, #ef4444 0%, #991b1b 100%)';
            btn.style.boxShadow = '0 2px 10px rgba(239, 68, 68, 0.35)';
            btn.dataset.saveState = 'dirty';
            btn.disabled = false;
        } else {
            btn.style.display = 'inline-block';
            btn.textContent = 'SAVE';
            btn.style.background = 'linear-gradient(180deg, #ff3fa4 0%, #b80d68 100%)';
            btn.style.boxShadow = '0 2px 10px rgba(255, 63, 164, 0.35)';
            btn.dataset.saveState = 'dirty';
            btn.disabled = false;
        }
    }

    const SP_SECTION_ORDER = {
        describe_yourself: 1,
        resume: 2,
        education: 3,
        experience: 4,
        skills_text: 5,
        academic_performance: 6,
        achievements: 7,
        certifications_url: 8,
        featured_at: 9,
        goals: 10,
        my_journey: 11,
        parents: 12,
        school_days: 13,
        my_childhood: 14,
        college_life: 15,
        my_struggles: 16,
        my_rolemodels: 17,
        my_strengths: 18,
        my_weakness: 19,
        tagged_friends: 20,
        tagged_teachers: 21,
        hobbies: 22,
        specialized_in: 23,
        autobiograph: 24,
    };

    async function saveStudentInfoPostRecord(payload, options) {
        if (!payload || !payload.section_key) return null;
        const uid = getActiveStudentUserId();
        // Optimistically update local cache immediately before network call
        const optimistic = {
            ...(cachedStudentInfoPosts[payload.section_key] || {}),
            ...payload,
            user_id: uid || undefined,
        };
        cachedStudentInfoPosts[payload.section_key] = optimistic;
        saveStudentInfoPostsCache(cachedStudentInfoPosts);

        try {
            const body = {
                ...payload,
                user_id: uid || undefined,
                sort_order: typeof payload.sort_order === 'number'
                    ? payload.sort_order
                    : (SP_SECTION_ORDER[payload.section_key] || 99),
            };
            const res = await fetch('/api/student/info-posts', {
                method: 'PUT',
                credentials: 'include',
                keepalive: true,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
            const json = await res.json().catch(() => ({}));
            if (res.ok && json?.success && json.data) {
                cachedStudentInfoPosts[payload.section_key] = json.data;
                saveStudentInfoPostsCache(cachedStudentInfoPosts);
                if (options && options.markSaved) {
                    const card = getStudentCardBySectionKey(payload.section_key);
                    if (card) setStudentCardSaveState(card, 'saved');
                }
                return json.data;
            }
            console.error('[StudentInfo Save Error]', res.status, json);
        } catch {}
        return null;
    }

    function applyStudentInfoPostsToDom(rows, options) {
        if (!Array.isArray(rows)) return;
        const map = {};
        rows.forEach(r => {
            if (r && r.section_key) map[r.section_key] = r;
        });
        if (!options?.skipCache) {
            cachedStudentInfoPosts = map;
            saveStudentInfoPostsCache(map);
        }

        const postAboutEl = document.getElementById('spPostAboutText');
        if (postAboutEl && document.activeElement !== postAboutEl) {
            const aboutVal = (map.describe_yourself && typeof map.describe_yourself.content === 'string')
                ? map.describe_yourself.content.trim()
                : '';
            postAboutEl.textContent = aboutVal;
        }

        const rMedia = document.getElementById('spResumeMediaContainer');
        const rImg = document.getElementById('spResumePreviewImg');
        if (rMedia && rImg) {
            const rUrl = (map.resume && map.resume.media_url) ? String(map.resume.media_url).trim() : '';
            if (rUrl) {
                rImg.src = rUrl;
                rMedia.style.display = 'block';
            } else {
                rImg.removeAttribute('src');
                rMedia.style.display = 'none';
            }
        }

        const cMedia = document.getElementById('spCertificationsMediaContainer');
        const cImg = document.getElementById('spCertificationsPreviewImg');
        if (cMedia && cImg) {
            const cUrl = (map.certifications_url && map.certifications_url.media_url) ? String(map.certifications_url.media_url).trim() : '';
            if (cUrl) {
                cImg.src = cUrl;
                cMedia.style.display = 'block';
            } else {
                cImg.removeAttribute('src');
                cMedia.style.display = 'none';
            }
        }

        document.querySelectorAll('[data-sp-section-key]').forEach(el => {
            if (document.activeElement === el) return;
            const key = el.getAttribute('data-sp-section-key');
            const val = (key && map[key] && typeof map[key].content === 'string')
                ? map[key].content.trim()
                : '';
            el.textContent = val;
        });

        ['tagged_friends', 'tagged_teachers'].forEach(groupKey => {
            const row = map[groupKey];
            const listEl = document.getElementById('spTagList_' + groupKey);
            if (!listEl) return;
            const vals = (row && Array.isArray(row.tagged_accounts)) ? row.tagged_accounts : [];
            const needed = Math.max(3, vals.length);
            while (listEl.querySelectorAll('input[data-sp-tag-group="' + groupKey + '"]').length < needed) {
                if (typeof window.addStudentTagRow === 'function') {
                    window.addStudentTagRow(groupKey, true);
                } else {
                    break;
                }
            }
            const inputs = listEl.querySelectorAll('input[data-sp-tag-group="' + groupKey + '"]');
            inputs.forEach((inp, idx) => {
                if (document.activeElement === inp) return;
                const item = vals[idx];
                if (!item) {
                    inp.value = '';
                    delete inp.dataset.taggedAccount;
                } else if (typeof item === 'string') {
                    inp.value = item.replace(/^(?:♾️|♾|∞|@)+/u, '');
                    delete inp.dataset.taggedAccount;
                } else {
                    inp.value = String(item.raw_username || item.username || item.display_name || '').replace(/^(?:♾️|♾|∞|@)+/u, '');
                    inp.dataset.taggedAccount = JSON.stringify(item);
                }
            });
        });

        Object.keys(map).forEach(k => {
            const row = map[k];
            if (!row) return;
            const hasVal = Boolean(
                (typeof row.content === 'string' && row.content.trim()) ||
                row.media_url ||
                (Array.isArray(row.tagged_accounts) && row.tagged_accounts.length > 0)
            );
            if (hasVal) {
                const card = getStudentCardBySectionKey(k);
                if (card) setStudentCardSaveState(card, 'hidden');
            }
        });
    }

    function applyStudentProfileToDom(data, options) {
        if (!data) return;
        if (!options?.skipCache) {
            cachedStudentProfile = data;
            saveStudentProfileCache(data);
        }
        const nameEl = document.getElementById('spDisplayName');
        if (nameEl && data.name) nameEl.textContent = data.name;

        const postNameEl = document.getElementById('spPostStudentName');
        if (postNameEl) postNameEl.textContent = (data.name || 'NAME OF THE STUDENT').toUpperCase();
        const postDobEl = document.getElementById('spPostDob');
        if (postDobEl) postDobEl.textContent = data.dob || 'D.O.B';
        const postStudyEl = document.getElementById('spPostStudyingIn');
        if (postStudyEl) postStudyEl.textContent = data.studying_in || data.course || 'STUDYING IN';
        const postInstEl = document.getElementById('spPostInstitute');
        if (postInstEl) postInstEl.textContent = data.institution || 'INSTITUTE NAME';
        const postAboutEl = document.getElementById('spPostAboutText');
        if (postAboutEl && document.activeElement !== postAboutEl && typeof cachedStudentInfoPosts.describe_yourself?.content !== 'string') {
            postAboutEl.textContent = data.bio || '';
        }
        const postAvEl = document.getElementById('spPostAvatar');
        if (postAvEl) {
            if (data.profile_image) {
                postAvEl.innerHTML = `<img src="${escapeHtml(data.profile_image)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block;" />`;
            } else {
                postAvEl.innerHTML = `<img src="/default-avatar.png" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block;" />`;
            }
        }

        const rNameEl = document.getElementById('spResumePostStudentName');
        if (rNameEl) rNameEl.textContent = (data.name || 'NAME OF THE STUDENT').toUpperCase();
        const rDobEl = document.getElementById('spResumePostDob');
        if (rDobEl) rDobEl.textContent = data.dob || 'D.O.B';
        const rStudyEl = document.getElementById('spResumePostStudyingIn');
        if (rStudyEl) rStudyEl.textContent = data.studying_in || data.course || 'STUDYING IN';
        const rInstEl = document.getElementById('spResumePostInstitute');
        if (rInstEl) rInstEl.textContent = data.institution || 'INSTITUTE NAME';
        const rAvEl = document.getElementById('spResumePostAvatar');
        if (rAvEl) {
            if (data.profile_image) {
                rAvEl.innerHTML = `<img src="${escapeHtml(data.profile_image)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block;" />`;
            } else {
                rAvEl.innerHTML = `<img src="/default-avatar.png" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block;" />`;
            }
        }
        const rMedia = document.getElementById('spResumeMediaContainer');
        const rImg = document.getElementById('spResumePreviewImg');
        if (rMedia && rImg && !cachedStudentInfoPosts.resume) {
            if (data.resume_url) {
                rImg.src = data.resume_url;
                rMedia.style.display = 'block';
            } else {
                rImg.removeAttribute('src');
                rMedia.style.display = 'none';
            }
        }

        document.querySelectorAll('[data-sp-card-name]').forEach(el => {
            el.textContent = (data.name || 'NAME OF THE STUDENT').toUpperCase();
        });
        document.querySelectorAll('[data-sp-card-dob]').forEach(el => {
            el.textContent = data.dob || 'D.O.B';
        });
        document.querySelectorAll('[data-sp-card-study]').forEach(el => {
            el.textContent = data.studying_in || data.course || 'STUDYING IN';
        });
        document.querySelectorAll('[data-sp-card-institute]').forEach(el => {
            el.textContent = data.institution || 'INSTITUTE NAME';
        });
        document.querySelectorAll('[data-sp-card-avatar]').forEach(el => {
            if (data.profile_image) {
                el.innerHTML = `<img src="${escapeHtml(data.profile_image)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block;" />`;
            } else {
                el.innerHTML = `<img src="/default-avatar.png" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block;" />`;
            }
        });

        const sections = (data.sections && typeof data.sections === 'object') ? data.sections : {};
        document.querySelectorAll('[data-sp-section-key]').forEach(el => {
            const key = el.getAttribute('data-sp-section-key');
            if (key && document.activeElement !== el && !cachedStudentInfoPosts[key]) {
                el.textContent = sections[key] || '';
            }
        });

        const cMedia = document.getElementById('spCertificationsMediaContainer');
        const cImg = document.getElementById('spCertificationsPreviewImg');
        if (cMedia && cImg && !cachedStudentInfoPosts.certifications_url) {
            if (sections.certifications_url) {
                cImg.src = sections.certifications_url;
                cMedia.style.display = 'block';
            } else {
                cImg.removeAttribute('src');
                cMedia.style.display = 'none';
            }
        }

        ['tagged_friends', 'tagged_teachers'].forEach(groupKey => {
            if (cachedStudentInfoPosts[groupKey]) return;
            const listEl = document.getElementById('spTagList_' + groupKey);
            if (!listEl) return;
            const vals = Array.isArray(sections[groupKey]) ? sections[groupKey] : [];
            const needed = Math.max(3, vals.length);
            while (listEl.querySelectorAll('input[data-sp-tag-group="' + groupKey + '"]').length < needed) {
                if (typeof window.addStudentTagRow === 'function') {
                    window.addStudentTagRow(groupKey, true);
                } else {
                    break;
                }
            }
            const inputs = listEl.querySelectorAll('input[data-sp-tag-group="' + groupKey + '"]');
            inputs.forEach((inp, idx) => {
                if (document.activeElement !== inp) {
                    const item = vals[idx];
                    if (!item) {
                        inp.value = '';
                        delete inp.dataset.taggedAccount;
                    } else if (typeof item === 'string') {
                        inp.value = item.replace(/^(?:♾️|♾|∞|@)+/u, '');
                        delete inp.dataset.taggedAccount;
                    } else {
                        inp.value = String(item.raw_username || item.username || item.display_name || '').replace(/^(?:♾️|♾|∞|@)+/u, '');
                        inp.dataset.taggedAccount = JSON.stringify(item);
                    }
                }
            });
        });

        const bannerImg = document.getElementById('spBannerImg');
        if (bannerImg) {
            if (data.background_image) {
                bannerImg.src = data.background_image;
                bannerImg.style.display = 'block';
            } else {
                bannerImg.style.display = 'none';
            }
        }
        const avImg = document.getElementById('spAvatarImg');
        if (avImg) {
            if (data.profile_image) {
                avImg.src = data.profile_image;
                avImg.style.display = 'block';
            } else if (options?.skipCache) {
                avImg.removeAttribute('src');
                avImg.style.display = 'none';
            }
        }
    }

    function isStudentProfileReadOnly() {
        return document.getElementById('studentProfilePage')?.dataset?.readonly === 'true';
    }

    window.setStudentProfileReadOnly = function (isReadOnly) {
        const sp = document.getElementById('studentProfilePage');
        if (!sp) return;
        const ro = Boolean(isReadOnly);
        sp.classList.toggle('sp-readonly-mode', ro);
        sp.dataset.readonly = ro ? 'true' : 'false';
        if (!ro) {
            delete sp.dataset.readonlyAuthorId;
        }
        const aboutEl = document.getElementById('spPostAboutText');
        if (aboutEl) {
            aboutEl.setAttribute('contenteditable', ro ? 'false' : 'true');
            if (ro) aboutEl.setAttribute('aria-disabled', 'true');
            else aboutEl.removeAttribute('aria-disabled');
        }
        sp.querySelectorAll('[data-sp-section-key]').forEach(el => {
            el.setAttribute('contenteditable', ro ? 'false' : 'true');
            if (ro) el.setAttribute('aria-disabled', 'true');
            else el.removeAttribute('aria-disabled');
        });
        sp.querySelectorAll('input, textarea, select').forEach(inp => {
            inp.disabled = ro;
            if ('readOnly' in inp) inp.readOnly = ro;
        });
        const avLabel = sp.querySelector('label.profile-feed-avatar-wrap');
        if (avLabel) avLabel.style.pointerEvents = ro ? 'none' : '';
    };

    window.closeReadOnlyStudentProfile = function () {
        const sp = document.getElementById('studentProfilePage');
        if (sp) sp.style.display = 'none';
        if (typeof window.resetInfinityUrlToHome === 'function') window.resetInfinityUrlToHome();
        window.setStudentProfileReadOnly(false);
        const homeFeed = document.getElementById('socialFeed');
        const socialPage = document.getElementById('socialMediaPage');
        const mh = document.getElementById('mainHeader');
        const ff = document.querySelector('.fixed-footer');
        if (socialPage) socialPage.style.display = 'block';
        if (homeFeed) homeFeed.style.display = 'flex';
        if (mh) mh.classList.remove('hidden');
        if (ff) ff.style.display = 'flex';
        activeView = 'home';
        try { localStorage.setItem('infinityActivePageView', 'home'); } catch {}
    };

    window.openReadOnlyStudentProfile = async function (authorId, fallbackInfo) {
        var _sHandle = (fallbackInfo && (fallbackInfo.username || fallbackInfo.handleLabel)) || '';
        if (typeof window.__maybePromptOwnAccount === 'function' && window.__maybePromptOwnAccount(authorId, _sHandle, () => window.openReadOnlyStudentProfile(authorId, fallbackInfo))) {
            return;
        }
        try { if (_sHandle && typeof window.setInfinityProfileUrl === 'function') window.setInfinityProfileUrl(_sHandle); } catch (_) {}
        if (!authorId) return;
        if (typeof closeUserMenuOverlay === 'function') closeUserMenuOverlay();
        if (typeof closeAllInfoHub === 'function') closeAllInfoHub();
        if (typeof setHomeFeedFloatingActionsVisible === 'function') setHomeFeedFloatingActionsVisible(false);

        const sp = document.getElementById('studentProfilePage');
        if (!sp) return;

        ['socialMediaPage', 'visitorFeedPage', 'marketMatrixPage', 'jobsMatrixPage', 'workerProfileOverlay', 'authorProfileOverlay', 'joinNetworkOverlay', 'individualOverlay'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
        const up = document.getElementById('userProfilePage');
        if (up) up.style.display = 'none';
        const mh = document.getElementById('mainHeader');
        if (mh) mh.classList.add('hidden');
        const ff = document.querySelector('.fixed-footer');
        if (ff) ff.style.display = 'flex';

        window.setStudentProfileReadOnly(true);
        sp.dataset.readonlyAuthorId = authorId;
        sp.style.display = 'flex';
        activeView = 'student-readonly';

        const nameEl = document.getElementById('spDisplayName');
        if (nameEl) nameEl.textContent = fallbackInfo?.displayName || 'STUDENT';
        const handleEl = document.getElementById('spHandle');
        if (handleEl) handleEl.textContent = fallbackInfo?.handleLabel || '∞student';
        const avImg = document.getElementById('spAvatarImg');
        if (avImg) {
            if (fallbackInfo?.avatarUrl) {
                avImg.src = fallbackInfo.avatarUrl;
                avImg.style.display = 'block';
            } else {
                avImg.removeAttribute('src');
                avImg.style.display = 'none';
            }
        }

        applyStudentInfoPostsToDom([], { skipCache: true });
        applyStudentProfileToDom({ name: fallbackInfo?.displayName || '' }, { skipCache: true });
        if (typeof window.applyProfileContactToDom === 'function') {
            window.applyProfileContactToDom({}, ['studentProfilePage']);
        }

        window.switchStudentProfileTab('info', document.getElementById('spTabInfo'));
        if (typeof window.switchStudentInfoSlide === 'function') window.switchStudentInfoSlide(0);

        const uidQs = '?user_id=' + encodeURIComponent(authorId);
        try {
            const [r, ipr, cr, avr] = await Promise.all([
                fetch('/api/student/profile' + uidQs, { credentials: 'include', cache: 'no-store' }),
                fetch('/api/student/info-posts' + uidQs, { credentials: 'include', cache: 'no-store' }),
                fetch('/api/profile/contact' + uidQs, { credentials: 'include', cache: 'no-store' }),
                fetch('/api/profile/avatar' + uidQs, { credentials: 'include', cache: 'no-store' }),
            ]);
            let profileData = null;
            if (r.ok) {
                const j = await r.json();
                if (j?.success && j.data) profileData = j.data;
            }
            if (avr.ok) {
                const avj = await avr.json();
                if (avj?.success && avj.data?.avatar_url) {
                    if (!profileData) profileData = {};
                    if (!profileData.profile_image) profileData.profile_image = avj.data.avatar_url;
                }
            }
            if (ipr.ok) {
                const ipj = await ipr.json();
                if (ipj?.success && Array.isArray(ipj.data)) {
                    applyStudentInfoPostsToDom(ipj.data, { skipCache: true });
                }
            }
            if (profileData) {
                applyStudentProfileToDom(profileData, { skipCache: true });
            }
            if (cr.ok) {
                const cj = await cr.json();
                if (cj?.success && cj.data && typeof window.applyProfileContactToDom === 'function') {
                    window.applyProfileContactToDom(cj.data, ['studentProfilePage']);
                }
            }
        } catch {}

        if (typeof window.renderDbFeedInto === 'function') {
            await window.renderDbFeedInto('spPostsFeed', 'author', authorId);
            const spFeed = document.getElementById('spPostsFeed');
            if (spFeed) {
                let likes = 0, comments = 0, reposts = 0;
                spFeed.querySelectorAll('.social-post-card').forEach(c => {
                    c.querySelectorAll('[contenteditable]').forEach(el => el.removeAttribute('contenteditable'));
                    c.querySelectorAll('.profile-feed-media-editor, .profile-feed-text-actions').forEach(el => el.remove());
                    const counts = c.querySelectorAll('.post-actions .action-btn .action-count');
                    if (counts[0]) likes += parseActionCount(counts[0].textContent);
                    if (counts[1]) comments += parseActionCount(counts[1].textContent);
                    if (counts[2]) reposts += parseActionCount(counts[2].textContent);
                });
                const lEl = document.getElementById('spLikesCount');
                const cEl = document.getElementById('spCommentsCount');
                const rEl = document.getElementById('spRepostsCount');
                if (lEl) lEl.textContent = formatCommentCount(likes);
                if (cEl) cEl.textContent = formatCommentCount(comments);
                if (rEl) rEl.textContent = formatCommentCount(reposts);
            }
        }
        window.setStudentProfileReadOnly(true);
        window.scrollTo(0, 0);
    };

    window.openStudentProfilePage = async function () {
        if (typeof window.setStudentProfileReadOnly === 'function') window.setStudentProfileReadOnly(false);
        if (typeof closeUserMenuOverlay === 'function') closeUserMenuOverlay();
        if (typeof closeAllInfoHub === 'function') closeAllInfoHub();
        if (typeof setHomeFeedFloatingActionsVisible === 'function') setHomeFeedFloatingActionsVisible(false);

        const sp = document.getElementById('studentProfilePage');
        if (!sp) return;

        ['socialMediaPage', 'visitorFeedPage', 'marketMatrixPage', 'jobsMatrixPage', 'workerProfileOverlay'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
        const up = document.getElementById('userProfilePage');
        if (up) up.style.display = 'none';
        const mh = document.getElementById('mainHeader');
        if (mh) mh.classList.add('hidden');
        const ff = document.querySelector('.fixed-footer');
        if (ff) ff.style.display = 'flex';

        sp.style.display = 'flex';
        activeView = 'student';
        try { localStorage.setItem('infinityActivePageView', 'student'); } catch {}

        const info = typeof getLoggedInProfileForView === 'function' ? getLoggedInProfileForView() : { displayName: 'STUDENT', handle: '∞student', avatarUrl: '' };
        const nameEl = document.getElementById('spDisplayName');
        if (nameEl) nameEl.textContent = info.displayName || 'STUDENT';
        const handleEl = document.getElementById('spHandle');
        if (handleEl) handleEl.textContent = info.handle || '∞student';
        const avImg = document.getElementById('spAvatarImg');
        if (avImg && info.avatarUrl) {
            avImg.src = info.avatarUrl;
            avImg.style.display = 'block';
        }

        window.switchStudentProfileTab('info', document.getElementById('spTabInfo'));
        if (typeof window.switchStudentInfoSlide === 'function') window.switchStudentInfoSlide(0);

        // Render cached local data immediately if present
        const localCaches = loadStudentCaches();
        if (localCaches.postsMap && typeof localCaches.postsMap === 'object') {
            applyStudentInfoPostsToDom(Object.values(localCaches.postsMap));
        }
        if (localCaches.profile && typeof localCaches.profile === 'object') {
            applyStudentProfileToDom(localCaches.profile);
        }

        const uid = getActiveStudentUserId();
        const uidQs = uid ? '?user_id=' + encodeURIComponent(uid) : '';

        try {
            const [r, ipr] = await Promise.all([
                fetch('/api/student/profile' + uidQs, { credentials: 'include', cache: 'no-store' }),
                fetch('/api/student/info-posts' + uidQs, { credentials: 'include', cache: 'no-store' }),
            ]);
            if (ipr.ok) {
                const ipj = await ipr.json();
                if (ipj?.success && Array.isArray(ipj.data)) {
                    applyStudentInfoPostsToDom(ipj.data);
                }
            }
            if (r.ok) {
                const j = await r.json();
                if (j?.success) {
                    if (j.data) {
                        applyStudentProfileToDom(j.data);
                    } else {
                        cachedStudentProfile = null;
                        try {
                            const { profileKey } = getStudentCacheKeys();
                            localStorage.removeItem(profileKey);
                        } catch {}
                        applyStudentProfileToDom({});
                    }
                }
            }
        } catch {}

        try {
            const cr = await fetch('/api/profile/contact' + uidQs, { credentials: 'include', cache: 'no-store' });
            if (cr.ok) {
                const cj = await cr.json();
                if (cj?.success && cj.data && typeof window.applyProfileContactToDom === 'function') {
                    window.applyProfileContactToDom(cj.data, ['studentProfilePage']);
                }
            }
        } catch {}

        if (typeof window.renderDbFeedInto === 'function') {
            void window.renderDbFeedInto('spPostsFeed', 'mine');
        }
        window.scrollTo(0, 0);
    };

    let spCurrentSlideIdx = 0;
    window.switchStudentInfoSlide = function (slideIdx) {
        const idx = Math.max(0, Math.min(2, Number(slideIdx) || 0));
        spCurrentSlideIdx = idx;
        const mainPage = document.getElementById('spInfoMainPage');
        const hubPage = document.getElementById('spInfoHubPage');
        const hubPage3 = document.getElementById('spInfoHubPage3');
        if (mainPage) mainPage.style.display = idx === 0 ? 'block' : 'none';
        if (hubPage) hubPage.style.display = idx === 1 ? 'block' : 'none';
        if (hubPage3) hubPage3.style.display = idx === 2 ? 'block' : 'none';
        document.querySelectorAll('#spCarouselFooterBar .sp-carousel-dot').forEach(dot => {
            dot.classList.toggle('active', Number(dot.getAttribute('data-sp-slide')) === idx);
        });
        window.scrollTo(0, 0);
    };
    window.stepStudentInfoSlide = function (delta) {
        window.switchStudentInfoSlide(spCurrentSlideIdx + (Number(delta) || 0));
    };

    window.switchStudentProfileTab = function (tab, btnEl) {
        const isFeed = tab === 'feed';
        const infoTab = document.getElementById('spTabInfo');
        const feedTab = document.getElementById('spTabFeed');
        if (infoTab) infoTab.classList.toggle('active', !isFeed);
        if (feedTab) feedTab.classList.toggle('active', isFeed);
        const infoSec = document.getElementById('spInfoSection');
        const feedSec = document.getElementById('spFeedSection');
        if (infoSec) infoSec.style.display = isFeed ? 'none' : 'block';
        if (feedSec) feedSec.style.display = isFeed ? 'block' : 'none';
        if (isFeed && typeof window.renderDbFeedInto === 'function') {
            const sp = document.getElementById('studentProfilePage');
            const roId = sp?.dataset?.readonly === 'true' ? sp.dataset.readonlyAuthorId : '';
            if (roId) {
                void window.renderDbFeedInto('spPostsFeed', 'author', roId).then(() => {
                    const f = document.getElementById('spPostsFeed');
                    f?.querySelectorAll('[contenteditable]').forEach(el => el.removeAttribute('contenteditable'));
                    f?.querySelectorAll('.profile-feed-media-editor, .profile-feed-text-actions').forEach(el => el.remove());
                });
            } else {
                void window.renderDbFeedInto('spPostsFeed', 'mine');
            }
        }
        if (typeof window.checkActiveFeedShimmer === 'function') window.checkActiveFeedShimmer();
    };

    window.filterStudentProfileTab = function (type, btnEl) {
        document.querySelectorAll('#spFeedSection .profile-tab-btn').forEach(b => b.classList.toggle('active', b === btnEl));
        const feed = document.getElementById('spPostsFeed');
        if (!feed) return;
        feed.classList.toggle('matrix-grid', type !== 'all');
        feed.querySelectorAll('.social-post-card').forEach(post => {
            const matches = type === 'all' || postCardMatchesType(post, type);
            post.style.display = matches ? 'flex' : 'none';
        });
        if (typeof bindMatrixClickHandlers === 'function') bindMatrixClickHandlers(feed);
        if (typeof window.syncProfileFeedEmptyState === 'function') {
            const isRo = typeof isStudentProfileReadOnly === 'function' ? isStudentProfileReadOnly() : false;
            window.syncProfileFeedEmptyState(feed, type, isRo);
        }
    };

    window.handleStudentBannerUpload = async function (input) {
        if (isStudentProfileReadOnly()) return;
        const file = input?.files?.[0];
        if (!file) return;
        try {
            const url = typeof window.uploadImageToImgBB === 'function' ? await window.uploadImageToImgBB(file, 'student-banner') : '';
            if (!url) return;
            const uid = getActiveStudentUserId();
            const res = await fetch('/api/student/profile', {
                method: 'PUT',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: uid || undefined, background_image: url }),
            });
            const json = await res.json().catch(() => ({}));
            if (res.ok && json?.success && json.data) {
                applyStudentProfileToDom(json.data);
            }
        } catch {}
    };

    window.handleStudentAvatarUpload = async function (input) {
        if (isStudentProfileReadOnly()) return;
        const file = input?.files?.[0];
        if (!file) return;
        try {
            const url = typeof window.uploadImageToImgBB === 'function' ? await window.uploadImageToImgBB(file, 'student-avatar') : '';
            if (!url) return;
            const uid = getActiveStudentUserId();
            await fetch('/api/profile/avatar', {
                method: 'PUT',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ avatar_url: url, user_id: uid || undefined }),
            }).catch(() => {});
            const res = await fetch('/api/student/profile', {
                method: 'PUT',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: uid || undefined, profile_image: url }),
            });
            const json = await res.json().catch(() => ({}));
            if (res.ok && json?.success && json.data) {
                applyStudentProfileToDom(json.data);
            }
            if (typeof window.applyProfileFeedAvatarToDom === 'function') {
                window.applyProfileFeedAvatarToDom(url);
            }
        } catch {}
    };

    const spSaveTimers = {};
    const spPendingFlushFns = {};

    function flushStudentPendingSaves() {
        Object.keys(spPendingFlushFns).forEach(k => {
            try {
                clearTimeout(spSaveTimers[k]);
                const fn = spPendingFlushFns[k];
                delete spPendingFlushFns[k];
                if (typeof fn === 'function') fn();
            } catch {}
        });
    }
    window.addEventListener('pagehide', flushStudentPendingSaves);
    window.addEventListener('beforeunload', flushStudentPendingSaves);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
            flushStudentPendingSaves();
        }
    });

    function getEditableText(el) {
        if (!el) return '';
        const raw = typeof el.innerText === 'string' ? el.innerText : el.textContent;
        return String(raw || '').replace(/\u00a0/g, ' ').trim();
    }

    window.scheduleStudentBioSave = function (el) {
        if (!el) return;
        if (!getEditableText(el) && el.innerHTML !== '') el.innerHTML = '';
        setStudentCardSaveState(el, 'dirty');
        clearTimeout(spSaveTimers.describe_yourself);
        spPendingFlushFns.describe_yourself = () => window.saveStudentInlineBio(el);
        spSaveTimers.describe_yourself = setTimeout(() => {
            delete spPendingFlushFns.describe_yourself;
            window.saveStudentInlineBio(el);
        }, 100);
    };

    window.saveStudentInlineBio = async function (el, options) {
        if (!el) return;
        clearTimeout(spSaveTimers.describe_yourself);
        delete spPendingFlushFns.describe_yourself;
        const bio = getEditableText(el);
        return await saveStudentInfoPostRecord({
            section_key: 'describe_yourself',
            title: 'Describe About Yourself',
            content: bio,
        }, options);
    };

    window.openStudentEditModal = function () {
        if (isStudentProfileReadOnly()) return;
        const modal = document.getElementById('studentEditModal');
        if (!modal) return;
        const d = cachedStudentProfile || {};
        const nameEl = document.getElementById('spDisplayName');
        document.getElementById('spEditName').value = d.name || nameEl?.textContent || '';
        document.getElementById('spEditDob').value = d.dob || '';
        document.getElementById('spEditStudyingIn').value = d.studying_in || d.course || '';
        document.getElementById('spEditInstitution').value = d.institution || '';
        const postAboutText = document.getElementById('spPostAboutText')?.textContent?.trim() || '';
        document.getElementById('spEditBio').value = cachedStudentInfoPosts.describe_yourself?.content ?? d.bio ?? postAboutText ?? '';
        modal.style.display = 'flex';
    };

    window.closeStudentEditModal = function () {
        const modal = document.getElementById('studentEditModal');
        if (modal) modal.style.display = 'none';
    };

    window.saveStudentProfileDetails = async function () {
        const btn = document.getElementById('spEditSaveBtn');
        if (btn) btn.disabled = true;
        try {
            const uid = getActiveStudentUserId();
            const payload = {
                user_id: uid || undefined,
                name: document.getElementById('spEditName').value.trim(),
                dob: document.getElementById('spEditDob').value.trim(),
                studying_in: document.getElementById('spEditStudyingIn').value.trim(),
                institution: document.getElementById('spEditInstitution').value.trim(),
                bio: document.getElementById('spEditBio').value.trim(),
            };
            const res = await fetch('/api/student/profile', {
                method: 'PUT',
                credentials: 'include',
                keepalive: true,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const json = await res.json().catch(() => ({}));
            if (res.ok && json?.success && json.data) {
                const postAboutEl = document.getElementById('spPostAboutText');
                if (postAboutEl) postAboutEl.textContent = payload.bio;
                await saveStudentInfoPostRecord({
                    section_key: 'describe_yourself',
                    title: 'Describe About Yourself',
                    content: payload.bio,
                });
                applyStudentProfileToDom(json.data);
                window.closeStudentEditModal();
            }
        } finally {
            if (btn) btn.disabled = false;
        }
    };


    window.handleStudentResumeUpload = async function (input) {
        if (isStudentProfileReadOnly()) return;
        const file = input?.files?.[0];
        if (!file) return;
        try {
            const url = typeof window.uploadImageToImgBB === 'function' ? await window.uploadImageToImgBB(file, 'student-resume') : '';
            if (!url) return;
            const saved = await saveStudentInfoPostRecord({
                section_key: 'resume',
                title: 'Upload Your Resume',
                media_url: url,
            }, { markSaved: true });
            if (saved) applyStudentInfoPostsToDom(Object.values(cachedStudentInfoPosts));
        } catch {}
    };

    window.removeStudentResume = async function () {
        if (isStudentProfileReadOnly()) return;
        const saved = await saveStudentInfoPostRecord({
            section_key: 'resume',
            title: 'Upload Your Resume',
            media_url: null,
        }, { markSaved: true });
        if (saved) applyStudentInfoPostsToDom(Object.values(cachedStudentInfoPosts));
    };

    window.scheduleStudentSectionSave = function (el) {
        if (isStudentProfileReadOnly()) return;
        if (!el) return;
        if (!getEditableText(el) && el.innerHTML !== '') el.innerHTML = '';
        setStudentCardSaveState(el, 'dirty');
        const key = el.getAttribute('data-sp-section-key');
        if (!key) return;
        clearTimeout(spSaveTimers[key]);
        spPendingFlushFns[key] = () => window.saveStudentSectionText(el);
        spSaveTimers[key] = setTimeout(() => {
            delete spPendingFlushFns[key];
            window.saveStudentSectionText(el);
        }, 100);
    };

    window.saveStudentSectionText = async function (el, options) {
        if (isStudentProfileReadOnly()) return;
        if (!el) return;
        const key = el.getAttribute('data-sp-section-key');
        if (!key) return;
        clearTimeout(spSaveTimers[key]);
        delete spPendingFlushFns[key];
        const val = getEditableText(el);
        const card = el.closest('.social-post-card');
        const headingEl = card ? card.querySelector('div[style*="#facc15"]') : null;
        const title = headingEl ? headingEl.textContent.trim() : key;
        return await saveStudentInfoPostRecord({
            section_key: key,
            title,
            content: val,
        }, options);
    };

    window.handleStudentSectionImageUpload = async function (input, key) {
        if (isStudentProfileReadOnly()) return;
        const file = input?.files?.[0];
        if (!file || !key) return;
        try {
            const url = typeof window.uploadImageToImgBB === 'function' ? await window.uploadImageToImgBB(file, 'student-section') : '';
            if (!url) return;
            const saved = await saveStudentInfoPostRecord({
                section_key: key,
                title: 'Certifications:',
                media_url: url,
            }, { markSaved: true });
            if (saved) applyStudentInfoPostsToDom(Object.values(cachedStudentInfoPosts));
        } catch {}
    };

    window.removeStudentSectionImage = async function (key) {
        if (isStudentProfileReadOnly()) return;
        if (!key) return;
        const saved = await saveStudentInfoPostRecord({
            section_key: key,
            title: 'Certifications:',
            media_url: null,
        }, { markSaved: true });
        if (saved) applyStudentInfoPostsToDom(Object.values(cachedStudentInfoPosts));
    };

    window.addStudentTagRow = function (groupKey, skipFocus) {
        const listEl = document.getElementById('spTagList_' + groupKey);
        if (!listEl) return;
        const row = document.createElement('div');
        row.className = 'sp-tag-row';
        row.style.cssText = 'display: flex; align-items: center; gap: 10px; margin-bottom: 8px;';
        row.innerHTML = `<button type="button" onclick="openStudentTagAccountPicker(this, '${groupKey}')" title="Tag an account" style="background: transparent; border: none; color: #fff; font-size: 1.15rem; font-weight: 800; cursor: pointer; padding: 0 2px; line-height: 1;"><i class="fa-solid fa-plus"></i></button><span style="color: rgba(255,255,255,0.65); font-size: 1.05rem; line-height: 1;">∞</span><input type="text" data-sp-tag-group="${groupKey}" placeholder="Search or type username" oninput="onStudentTagInput(this, '${groupKey}')" onblur="setTimeout(() => saveStudentTagGroup('${groupKey}'), 180)" style="flex: 1; max-width: 280px; background: transparent; border: none; border-bottom: 1px solid rgba(255,255,255,0.45); color: #fff; font-size: 0.9rem; padding: 3px 4px; outline: none;" />`;
        const inp = row.querySelector('input');
        if (inp && isStudentProfileReadOnly()) {
            inp.disabled = true;
            inp.readOnly = true;
        }
        listEl.appendChild(row);
        if (!skipFocus && !isStudentProfileReadOnly() && inp) {
            inp.focus();
        }
    };

    window.saveStudentTagGroup = async function (groupKey, options) {
        if (isStudentProfileReadOnly()) return;
        clearTimeout(spSaveTimers[groupKey]);
        delete spPendingFlushFns[groupKey];
        const listEl = document.getElementById('spTagList_' + groupKey);
        if (!listEl) return;
        const taggedAccounts = [];
        const handles = [];
        listEl.querySelectorAll('input[data-sp-tag-group="' + groupKey + '"]').forEach(inp => {
            const rawVal = inp.value.trim().replace(/^(?:♾️|♾|∞|@)+/u, '');
            if (!rawVal) return;
            handles.push('∞' + rawVal);
            let parsed = null;
            if (inp.dataset.taggedAccount) {
                try { parsed = JSON.parse(inp.dataset.taggedAccount); } catch {}
            }
            if (parsed && String(parsed.raw_username || '').toLowerCase() === rawVal.toLowerCase()) {
                taggedAccounts.push(parsed);
            } else {
                taggedAccounts.push({
                    raw_username: rawVal,
                    username: '∞' + rawVal,
                });
            }
        });
        return await saveStudentInfoPostRecord({
            section_key: groupKey,
            title: groupKey === 'tagged_friends' ? 'Tag Your Friends:' : 'Tag Your Teachers:',
            content: handles.join(', '),
            tagged_accounts: taggedAccounts,
        }, options);
    };

    let spTagPickerDebounce = null;
    window.closeStudentTagPicker = function () {
        const existing = document.getElementById('spTagAccountPicker');
        if (existing) existing.remove();
    };

    async function renderStudentTagPickerResults(resultsEl, query, targetInp, groupKey) {
        if (!resultsEl) return;
        resultsEl.innerHTML = '<div style="padding:10px;color:#94a3b8;font-size:0.82rem;">Searching accounts...</div>';
        try {
            const res = await fetch('/api/teams/search-users?q=' + encodeURIComponent(query || ''), { credentials: 'include' });
            const json = await res.json().catch(() => ({}));
            const list = Array.isArray(json?.data) ? json.data.slice(0, 12) : [];
            if (!list.length) {
                resultsEl.innerHTML = '<div style="padding:10px;color:#94a3b8;font-size:0.82rem;">No matching accounts found</div>';
                return;
            }
            resultsEl.innerHTML = '';
            list.forEach(acc => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.style.cssText = 'width:100%;display:flex;align-items:center;gap:10px;padding:8px 10px;background:transparent;border:none;border-bottom:1px solid rgba(255,255,255,0.08);color:#fff;cursor:pointer;text-align:left;';
                btn.onmouseenter = () => { btn.style.background = 'rgba(0,240,255,0.12)'; };
                btn.onmouseleave = () => { btn.style.background = 'transparent'; };
                const initial = escapeHtml(String(acc.display_name || acc.raw_username || 'U')[0].toUpperCase());
                const avHtml = acc.avatar_url
                    ? `<img src="${escapeHtml(acc.avatar_url)}" alt="" style="width:30px;height:30px;border-radius:50%;object-fit:cover;flex-shrink:0;" />`
                    : `<div style="width:30px;height:30px;border-radius:50%;background:linear-gradient(135deg,#00f0ff,#ff007f);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:0.82rem;flex-shrink:0;">${initial}</div>`;
                const typeLabel = acc.account_type === 'student' ? 'Student' : acc.account_type === 'creator' ? 'Work' : acc.account_type === 'business' ? 'Business' : acc.account_type === 'government' ? 'Government' : 'User';
                btn.innerHTML = `${avHtml}<div style="flex:1;min-width:0;"><div style="font-size:0.86rem;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(acc.display_name || acc.raw_username)}</div><div style="font-size:0.75rem;color:#00f0ff;">${escapeHtml(acc.username || ('∞' + acc.raw_username))} · ${escapeHtml(typeLabel)}</div></div>`;
                btn.onclick = async (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (targetInp) {
                        targetInp.value = acc.raw_username || String(acc.username || '').replace(/^(?:♾️|♾|∞|@)+/u, '');
                        targetInp.dataset.taggedAccount = JSON.stringify({
                            user_id: acc.id,
                            username: acc.username,
                            raw_username: acc.raw_username,
                            display_name: acc.display_name,
                            account_type: acc.account_type,
                        });
                    }
                    window.closeStudentTagPicker();
                    await window.saveStudentTagGroup(groupKey);
                };
                resultsEl.appendChild(btn);
            });
        } catch {
            resultsEl.innerHTML = '<div style="padding:10px;color:#f87171;font-size:0.82rem;">Failed to load accounts</div>';
        }
    }

    window.openStudentTagAccountPicker = function (btnEl, groupKey) {
        if (isStudentProfileReadOnly()) return;
        const row = btnEl?.closest('.sp-tag-row');
        const targetInp = row ? row.querySelector('input[data-sp-tag-group]') : null;
        window.closeStudentTagPicker();

        const picker = document.createElement('div');
        picker.id = 'spTagAccountPicker';
        picker.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.68);display:flex;align-items:center;justify-content:center;padding:16px;';
        picker.onclick = (e) => {
            if (e.target === picker) window.closeStudentTagPicker();
        };

        const box = document.createElement('div');
        box.style.cssText = 'width:100%;max-width:360px;background:#0a111a;border:1px solid rgba(0,240,255,0.45);border-radius:12px;overflow:hidden;box-shadow:0 14px 36px rgba(0,0,0,0.65);';
        const title = groupKey === 'tagged_friends' ? 'Tag a Friend' : 'Tag a Teacher';
        box.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-bottom:1px solid rgba(255,255,255,0.1);">
                <span style="color:#facc15;font-weight:700;font-size:0.95rem;">${title}</span>
                <button type="button" onclick="closeStudentTagPicker()" style="background:transparent;border:none;color:#94a3b8;font-size:1.1rem;cursor:pointer;">×</button>
            </div>
            <div style="padding:10px 12px;border-bottom:1px solid rgba(255,255,255,0.08);">
                <input type="text" id="spTagPickerSearchInput" placeholder="Search name or ∞username..." style="width:100%;box-sizing:border-box;background:#050a10;border:1px solid rgba(0,240,255,0.35);border-radius:8px;padding:8px 10px;color:#fff;font-size:0.86rem;outline:none;" />
            </div>
            <div id="spTagPickerResults" style="max-height:260px;overflow-y:auto;"></div>
        `;
        picker.appendChild(box);
        document.body.appendChild(picker);

        const searchInp = document.getElementById('spTagPickerSearchInput');
        const resultsEl = document.getElementById('spTagPickerResults');
        if (searchInp) {
            searchInp.value = targetInp ? targetInp.value.trim() : '';
            searchInp.focus();
            searchInp.oninput = () => {
                clearTimeout(spTagPickerDebounce);
                spTagPickerDebounce = setTimeout(() => {
                    renderStudentTagPickerResults(resultsEl, searchInp.value.trim(), targetInp, groupKey);
                }, 180);
            };
        }
        renderStudentTagPickerResults(resultsEl, searchInp ? searchInp.value.trim() : '', targetInp, groupKey);
    };

    window.onStudentTagInput = function (inpEl, groupKey) {
        if (!inpEl) return;
        setStudentCardSaveState(inpEl, 'dirty');
        delete inpEl.dataset.taggedAccount;
        if (!groupKey) return;
        clearTimeout(spSaveTimers[groupKey]);
        spPendingFlushFns[groupKey] = () => window.saveStudentTagGroup(groupKey);
        spSaveTimers[groupKey] = setTimeout(() => {
            delete spPendingFlushFns[groupKey];
            window.saveStudentTagGroup(groupKey);
        }, 300);
    };

    window.saveStudentCardFromButton = async function (btnEl) {
        const card = btnEl?.closest('.social-post-card');
        if (!card || !btnEl) return;
        setStudentCardSaveState(card, 'saving');

        let saved = null;
        let sectionKey = '';
        let postTitle = '';
        let postText = '';
        let postMediaUrl = null;
        try {
            const aboutEl = card.querySelector('#spPostAboutText');
            const secEl = card.querySelector('[data-sp-section-key]');
            const tagListEl = card.querySelector('[id^="spTagList_"]');

            if (aboutEl) {
                sectionKey = 'describe_yourself';
                postTitle = 'Describe About Yourself';
                postText = getEditableText(aboutEl);
                saved = await window.saveStudentInlineBio(aboutEl, { markSaved: true });
            } else if (secEl) {
                sectionKey = secEl.getAttribute('data-sp-section-key') || '';
                const headingEl = card.querySelector('div[style*="#facc15"]');
                postTitle = headingEl ? headingEl.textContent.trim() : sectionKey;
                postText = getEditableText(secEl);
                saved = await window.saveStudentSectionText(secEl, { markSaved: true });
            } else if (tagListEl) {
                const groupKey = tagListEl.id.replace('spTagList_', '');
                sectionKey = groupKey;
                postTitle = groupKey === 'tagged_friends' ? 'Tag Your Friends:' : 'Tag Your Teachers:';
                saved = await window.saveStudentTagGroup(groupKey, { markSaved: true });
                postText = saved?.content || '';
            } else if (card.id === 'spResumePostCard') {
                sectionKey = 'resume';
                const rMedia = document.getElementById('spResumeMediaContainer');
                const rImg = document.getElementById('spResumePreviewImg');
                postMediaUrl = (rMedia && rMedia.style.display !== 'none' && rImg?.getAttribute('src')) ? rImg.getAttribute('src') : null;
                postTitle = 'Upload Your Resume';
                saved = await saveStudentInfoPostRecord({
                    section_key: 'resume',
                    title: postTitle,
                    media_url: postMediaUrl,
                }, { markSaved: true });
            } else if (card.id === 'spCertificationsPostCard') {
                sectionKey = 'certifications_url';
                const cMedia = document.getElementById('spCertificationsMediaContainer');
                const cImg = document.getElementById('spCertificationsPreviewImg');
                postMediaUrl = (cMedia && cMedia.style.display !== 'none' && cImg?.getAttribute('src')) ? cImg.getAttribute('src') : null;
                postTitle = 'Certifications:';
                saved = await saveStudentInfoPostRecord({
                    section_key: 'certifications_url',
                    title: postTitle,
                    media_url: postMediaUrl,
                }, { markSaved: true });
            }
        } catch {}

        if (saved) {
            setStudentCardSaveState(card, 'saved');
            const hasContent = Boolean(postTitle || postText || postMediaUrl);
            if (hasContent) {
                const titleHtml = postTitle
                    ? `<div style="font-family: 'Times New Roman', serif; font-size: 1.25rem; font-weight: 800; color: #facc15; margin-bottom: 6px;">${escapeHtml(postTitle)}</div>`
                    : '';
                const bodyHtml = postText
                    ? `<div style="white-space: pre-wrap; color: rgba(255,255,255,0.92);">${escapeHtml(postText)}</div>`
                    : '';
                const finalHtml = titleHtml + bodyHtml;
                try {
                    const uid = getActiveStudentUserId();
                    const postMapKey = 'infinityStudentFeedPostIds_' + (uid || 'default');
                    let postIdMap = {};
                    try { postIdMap = JSON.parse(localStorage.getItem(postMapKey) || '{}') || {}; } catch {}

                    let existingPostId = card.dataset.feedPostId || (sectionKey ? postIdMap[sectionKey] : '') || '';
                    if (!existingPostId && postTitle) {
                        try {
                            const fRes = await fetch('/api/posts/feed?feed_type=mine&limit=all', { credentials: 'include', cache: 'no-store' });
                            if (fRes.ok) {
                                const fJson = await fRes.json();
                                const items = Array.isArray(fJson?.data) ? fJson.data : [];
                                const marker = `>${escapeHtml(postTitle)}</div>`;
                                const match = items.find(it => typeof it?.content === 'string' && it.content.includes(marker));
                                if (match?.id) existingPostId = match.id;
                            }
                        } catch {}
                    }

                    let pRes = null;
                    if (existingPostId) {
                        pRes = await fetch('/api/posts', {
                            method: 'PATCH',
                            credentials: 'include',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                id: existingPostId,
                                content: finalHtml,
                                media_url: postMediaUrl || null,
                            }),
                        });
                    }

                    if (!pRes || !pRes.ok) {
                        const postType = postMediaUrl ? 'image' : 'text';
                        pRes = await fetch('/api/posts', {
                            method: 'POST',
                            credentials: 'include',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                                type: postType,
                                types: [postType],
                                content: finalHtml,
                                media_url: postMediaUrl || null,
                                visibility: 'public',
                                author_id: uid || undefined,
                            }),
                        });
                    }

                    if (pRes && pRes.ok) {
                        const pJson = await pRes.json().catch(() => ({}));
                        const savedPostId = pJson?.data?.id || existingPostId;
                        if (savedPostId) {
                            card.dataset.feedPostId = savedPostId;
                            if (sectionKey) {
                                postIdMap[sectionKey] = savedPostId;
                                try { localStorage.setItem(postMapKey, JSON.stringify(postIdMap)); } catch {}
                            }
                        }
                        if (typeof window.renderDbFeedInto === 'function') {
                            void window.renderDbFeedInto('socialFeed', 'home');
                            void window.renderDbFeedInto('spPostsFeed', 'mine');
                        }
                    }
                } catch {}
            }
        } else {
            setStudentCardSaveState(card, 'failed');
            setTimeout(() => {
                if (btnEl.dataset.saveState !== 'saved') {
                    setStudentCardSaveState(card, 'dirty');
                }
            }, 2000);
        }
    };

    document.addEventListener('word-editor-save', (e) => {
        const target = e.target;
        if (!target || !target.closest || !target.closest('#studentProfilePage')) return;
        const card = target.closest('.social-post-card');
        const saveBtn = card?.querySelector('.sp-card-save-btn');
        if (saveBtn && typeof window.saveStudentCardFromButton === 'function') {
            void window.saveStudentCardFromButton(saveBtn);
        }
    });

    const PG_GAME_TEAM_SIZES = {
        cricket: 11,
        kabaddi: 7,
        chess: 1,
        carrom: 2,
        kho_kho: 9,
        volleyball: 6,
        football: 11,
    };
    const PG_GAME_LABELS = {
        cricket: 'Cricket',
        kabaddi: 'Kabaddi',
        chess: 'Chess',
        carrom: 'Carrom',
        kho_kho: 'Kho Kho',
        volleyball: 'Volleyball',
        football: 'Football',
    };
    let pgTaggedMembers = {};
    let pgSearchTimer = null;

    window.onPlaygroundGameChange = function (gameVal) {
        const numEl = document.getElementById('pgRequiredMembersInput');
        if (numEl && PG_GAME_TEAM_SIZES[gameVal]) {
            numEl.value = String(PG_GAME_TEAM_SIZES[gameVal]);
        }
    };

    let pgActiveTeamsTab = 'create';
    let pgCachedTeams = [];

    function normalizePlaygroundUsername(val) {
        return String(val || '').replace(/^(?:♾️|♾|∞|@)+/u, '').trim().toLowerCase();
    }

    function getActivePlaygroundAccount() {
        try {
            if (typeof activeAuthUser !== 'undefined' && activeAuthUser && activeAuthUser.profile && activeAuthUser.profile.id) {
                const t = String(activeAuthUser.profile.account_type || 'personal').toLowerCase();
                return {
                    id: String(activeAuthUser.profile.id).trim(),
                    accountType: ['personal', 'student', 'creator', 'business', 'government'].includes(t) ? t : 'personal',
                    username: normalizePlaygroundUsername(activeAuthUser.profile.username || activeAuthUser.username || ''),
                };
            }
            const ud = JSON.parse(localStorage.getItem('userData') || 'null');
            if (ud && ud.profile && ud.profile.id) {
                const t = String(ud.profile.account_type || 'personal').toLowerCase();
                return {
                    id: String(ud.profile.id).trim(),
                    accountType: ['personal', 'student', 'creator', 'business', 'government'].includes(t) ? t : 'personal',
                    username: normalizePlaygroundUsername(ud.profile.username || ud.username || ''),
                };
            }
            const sessions = JSON.parse(localStorage.getItem('infinityAccountSessions') || '{}') || {};
            for (const key of ['personal', 'student', 'creator', 'business', 'government']) {
                const sess = sessions[key];
                if (sess && sess.profile && sess.profile.id) {
                    const t = String(sess.profile.account_type || key).toLowerCase();
                    return {
                        id: String(sess.profile.id).trim(),
                        accountType: ['personal', 'student', 'creator', 'business', 'government'].includes(t) ? t : 'personal',
                        username: normalizePlaygroundUsername(sess.profile.username || sess.username || ''),
                    };
                }
            }
        } catch {}
        return { id: '', accountType: 'personal', username: '' };
    }

    function isCurrentUserInPlaygroundTeam(team, acct) {
        if (!team || !acct) return false;
        const creatorId = String(team.creator_id || '').trim();
        if (acct.id && creatorId && creatorId === acct.id) return true;
        const tagged = Array.isArray(team.tagged_members) ? team.tagged_members : [];
        return tagged.some(m => {
            if (!m) return false;
            const mid = String(m.id || '').trim();
            if (acct.id && mid && mid === acct.id) return true;
            const mun = normalizePlaygroundUsername(m.username || '');
            if (acct.username && mun && mun === acct.username) return true;
            return false;
        });
    }

    function renderPlaygroundTeamsInto(listEl, teams, emptyMsg) {
        if (!listEl) return;
        if (!Array.isArray(teams) || !teams.length) {
            listEl.innerHTML = `<div style="padding:12px 0;color:#64748b;font-size:0.86rem;">${escapeHtml(emptyMsg || 'No teams found.')}</div>`;
            return;
        }
        listEl.innerHTML = '';
        teams.forEach(team => {
            const gLabel = PG_GAME_LABELS[team.game] || team.game || 'Game';
            const tagged = Array.isArray(team.tagged_members) ? team.tagged_members : [];
            const taggedStr = tagged.map(m => '@' + String(m.username || m.displayName || '').replace(/^@+/, '')).filter(Boolean).join(', ');
            const creatorName = String(team.creator_display_name || '').trim();
            const creatorUn = String(team.creator_username || '').replace(/^@+/, '').trim();
            const creatorLabel = creatorName && creatorUn
                ? `${creatorName} (@${creatorUn})`
                : (creatorUn ? `@${creatorUn}` : creatorName);
            const card = document.createElement('div');
            card.style.cssText = 'padding:12px 14px;border:1px solid #e2e8f0;border-radius:12px;background:#f8fafc;';
            card.innerHTML = `
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">
                    <strong style="font-size:0.95rem;color:#0f172a;">${escapeHtml(team.team_name || '')}</strong>
                    <span style="font-size:0.75rem;font-weight:700;color:#6d28d9;background:#ede9fe;padding:3px 8px;border-radius:999px;">${escapeHtml(gLabel)} • ${Number(team.required_members || 1)}</span>
                </div>
                ${creatorLabel ? `<div style="font-size:0.78rem;color:#475569;margin-bottom:4px;font-weight:600;">By ${escapeHtml(creatorLabel)}</div>` : ''}
                ${team.description ? `<div style="font-size:0.84rem;color:#334155;margin-bottom:4px;white-space:pre-wrap;">${escapeHtml(team.description)}</div>` : ''}
                ${taggedStr ? `<div style="font-size:0.8rem;color:#6d28d9;font-weight:600;">Tagged: ${escapeHtml(taggedStr)}</div>` : ''}
            `;
            listEl.appendChild(card);
        });
    }

    function renderActivePlaygroundTabList() {
        const tabListEl = document.getElementById('pgTabTeamsList');
        const titleEl = document.getElementById('pgTabViewTitle');
        if (!tabListEl) return;
        const acct = getActivePlaygroundAccount();
        if (pgActiveTeamsTab === 'my') {
            if (titleEl) titleEl.textContent = 'MY TEAMS';
            const myTeams = pgCachedTeams.filter(t => isCurrentUserInPlaygroundTeam(t, acct));
            renderPlaygroundTeamsInto(tabListEl, myTeams, 'You are not in any teams yet.');
        } else if (pgActiveTeamsTab === 'other') {
            if (titleEl) titleEl.textContent = 'OTHER TEAMS';
            const otherTeams = pgCachedTeams.filter(t => !isCurrentUserInPlaygroundTeam(t, acct));
            renderPlaygroundTeamsInto(tabListEl, otherTeams, 'No other teams formed yet.');
        }
    }

    window.switchPlaygroundTeamsTab = function (mode) {
        const nextMode = (mode === pgActiveTeamsTab && mode !== 'create') ? 'create' : (mode || 'create');
        pgActiveTeamsTab = nextMode;

        const createWrap = document.getElementById('pgCreateFormWrap');
        const tabView = document.getElementById('pgTeamsTabView');
        const myBtn = document.getElementById('pgTabMyTeamsBtn');
        const otherBtn = document.getElementById('pgTabOtherTeamsBtn');

        if (myBtn) {
            myBtn.style.background = nextMode === 'my' ? '#09444c' : '#05282e';
            myBtn.style.color = nextMode === 'my' ? '#00ffcc' : '#ffffff';
            myBtn.style.boxShadow = nextMode === 'my' ? 'inset 0 -3px 0 #00f0ff' : 'none';
        }
        if (otherBtn) {
            otherBtn.style.background = nextMode === 'other' ? '#09444c' : '#05282e';
            otherBtn.style.color = nextMode === 'other' ? '#00ffcc' : '#ffffff';
            otherBtn.style.boxShadow = nextMode === 'other' ? 'inset 0 -3px 0 #00f0ff' : 'none';
        }

        if (nextMode === 'create') {
            if (createWrap) createWrap.style.display = 'block';
            if (tabView) tabView.style.display = 'none';
        } else {
            if (createWrap) createWrap.style.display = 'none';
            if (tabView) tabView.style.display = 'block';
            renderActivePlaygroundTabList();
        }
    };

    window.loadPlaygroundTeams = async function () {
        const listEl = document.getElementById('pgSavedTeamsList');
        const tabListEl = document.getElementById('pgTabTeamsList');
        if (listEl) listEl.innerHTML = '<div style="padding:8px 0;color:#64748b;font-size:0.85rem;">Loading teams...</div>';
        if (tabListEl && pgActiveTeamsTab !== 'create') {
            tabListEl.innerHTML = '<div style="padding:8px 0;color:#64748b;font-size:0.85rem;">Loading teams...</div>';
        }
        try {
            const res = await fetch('/api/playground', { credentials: 'include', cache: 'no-store' });
            const json = await res.json().catch(() => ({}));
            pgCachedTeams = Array.isArray(json?.data) ? json.data : [];
            if (listEl) {
                renderPlaygroundTeamsInto(listEl, pgCachedTeams, 'No teams created yet.');
            }
            if (pgActiveTeamsTab === 'my' || pgActiveTeamsTab === 'other') {
                renderActivePlaygroundTabList();
            }
        } catch {
            if (listEl) listEl.innerHTML = '<div style="padding:8px 0;color:#ef4444;font-size:0.85rem;">Failed to load teams.</div>';
            if (tabListEl && pgActiveTeamsTab !== 'create') {
                tabListEl.innerHTML = '<div style="padding:8px 0;color:#ef4444;font-size:0.85rem;">Failed to load teams.</div>';
            }
        }
    };

    window.openPlaygroundTeamPage = function () {
        const page = document.getElementById('playgroundTeamPage');
        if (!page) return;
        pgTaggedMembers = {};
        pgActiveTeamsTab = 'create';
        window.switchPlaygroundTeamsTab('create');
        const sel = document.getElementById('pgGameSelect');
        if (sel) {
            sel.value = 'cricket';
            window.onPlaygroundGameChange('cricket');
        }
        const searchEl = document.getElementById('pgMemberSearchInput');
        if (searchEl) searchEl.value = '';
        page.style.display = 'block';
        window.searchPlaygroundMembers('');
        void window.loadPlaygroundTeams();
    };

    window.closePlaygroundTeamPage = function () {
        const page = document.getElementById('playgroundTeamPage');
        if (page) page.style.display = 'none';
    };

    window.togglePlaygroundTagMember = function (btnEl, userKey, displayName, username) {
        if (!userKey) return;
        if (pgTaggedMembers[userKey]) {
            delete pgTaggedMembers[userKey];
            btnEl.textContent = 'Tag +';
            btnEl.style.background = '#7c3aed';
            btnEl.style.color = '#ffffff';
        } else {
            pgTaggedMembers[userKey] = { id: userKey, displayName, username };
            btnEl.textContent = 'Tagged ✓';
            btnEl.style.background = '#f3e8ff';
            btnEl.style.color = '#7c3aed';
        }
    };

    window.searchPlaygroundMembers = function (query) {
        clearTimeout(pgSearchTimer);
        pgSearchTimer = setTimeout(async () => {
            const listEl = document.getElementById('pgMembersList');
            if (!listEl) return;
            listEl.innerHTML = '<div style="padding:10px;color:#64748b;font-size:0.86rem;">Searching members...</div>';
            try {
                const activeAcct = getActivePlaygroundAccount();
                const res = await fetch('/api/teams/search-users?q=' + encodeURIComponent(query || '') + '&account_type=' + encodeURIComponent(activeAcct.accountType), { credentials: 'include' });
                const json = await res.json().catch(() => ({}));
                const users = Array.isArray(json?.data) ? json.data : [];
                if (!users.length) {
                    listEl.innerHTML = '<div style="padding:10px;color:#64748b;font-size:0.86rem;">No matching members found.</div>';
                    return;
                }
                listEl.innerHTML = '';
                users.forEach(acc => {
                    const rawUn = String(acc.raw_username || acc.username || 'user').replace(/^(?:♾️|♾|∞|@)+/u, '');
                    const disp = String(acc.display_name || rawUn || 'User');
                    const key = String(acc.id || rawUn);
                    const isTagged = Boolean(pgTaggedMembers[key]);
                    const initial = escapeHtml(disp.trim()[0]?.toUpperCase() || 'U');

                    const row = document.createElement('div');
                    row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border:1px solid #e2e8f0;border-radius:12px;background:#ffffff;';
                    row.innerHTML = `
                        <div style="display:flex;align-items:center;gap:12px;min-width:0;">
                            <div style="width:42px;height:42px;border-radius:50%;background:#ede9fe;color:#6d28d9;font-weight:700;font-size:0.95rem;display:flex;align-items:center;justify-content:center;flex-shrink:0;overflow:hidden;">
                                ${acc.avatar_url ? `<img src="${escapeHtml(acc.avatar_url)}" alt="" style="width:100%;height:100%;object-fit:cover;" />` : initial}
                            </div>
                            <div style="min-width:0;">
                                <div style="font-weight:700;color:#0f172a;font-size:0.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(disp)}</div>
                                <div style="color:#64748b;font-size:0.84rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">@${escapeHtml(rawUn)}</div>
                            </div>
                        </div>
                        <button type="button" style="border:none;border-radius:10px;padding:9px 16px;font-weight:700;font-size:0.88rem;cursor:pointer;flex-shrink:0;background:${isTagged ? '#f3e8ff' : '#7c3aed'};color:${isTagged ? '#7c3aed' : '#ffffff'};">${isTagged ? 'Tagged ✓' : 'Tag +'}</button>
                    `;
                    const tagBtn = row.querySelector('button');
                    if (tagBtn) {
                        tagBtn.onclick = () => window.togglePlaygroundTagMember(tagBtn, key, disp, rawUn);
                    }
                    listEl.appendChild(row);
                });
            } catch {
                listEl.innerHTML = '<div style="padding:10px;color:#ef4444;font-size:0.86rem;">Failed to load members.</div>';
            }
        }, 180);
    };

    window.submitPlaygroundTeam = async function () {
        const game = document.getElementById('pgGameSelect')?.value || 'cricket';
        const gameName = PG_GAME_LABELS[game] || game;
        const teamName = document.getElementById('pgTeamNameInput')?.value.trim() || '';
        const reqMembers = document.getElementById('pgRequiredMembersInput')?.value.trim() || String(PG_GAME_TEAM_SIZES[game] || 1);
        const desc = document.getElementById('pgDescriptionInput')?.value.trim() || '';
        const tagged = Object.values(pgTaggedMembers).map(m => '@' + m.username).join(', ');
        if (!teamName) {
            alert('Please enter a Team Name.');
            return;
        }
        const btn = document.getElementById('pgCreateTeamBtn');
        if (btn) {
            btn.disabled = true;
            btn.textContent = 'Creating...';
        }
        try {
            const activeAcct = getActivePlaygroundAccount();
            const res = await fetch('/api/playground', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    creator_id: activeAcct.id || null,
                    account_type: activeAcct.accountType,
                    game,
                    team_name: teamName,
                    required_members: Number(reqMembers) || 1,
                    description: desc,
                    tagged_members: Object.values(pgTaggedMembers),
                }),
            });
            const json = await res.json().catch(() => ({}));
            if (res.ok && json?.success) {
                const nameInp = document.getElementById('pgTeamNameInput');
                const descInp = document.getElementById('pgDescriptionInput');
                if (nameInp) nameInp.value = '';
                if (descInp) descInp.value = '';
                pgTaggedMembers = {};
                if (typeof window.renderDbFeedInto === 'function') {
                    void window.renderDbFeedInto('socialFeed', 'home');
                    void window.renderDbFeedInto('spPostsFeed', 'mine');
                }
                await window.loadPlaygroundTeams();
                window.searchPlaygroundMembers('');
            } else {
                alert(json?.error?.message || 'Could not create team. Please try again.');
            }
        } catch {
            alert('Network error creating team.');
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = 'Create Team';
            }
        }
    };

    let voiActiveCategory = 'library';
    let voiSelectedFiles = [];

    window.navigateFromOverlayFooter = function (target) {
        const voiPage = document.getElementById('viewOnlyImagesPage');
        if (voiPage) voiPage.style.display = 'none';
        const pgPage = document.getElementById('playgroundTeamPage');
        if (pgPage) pgPage.style.display = 'none';
        const srOverlay = document.getElementById('sendRequestPageOverlay');
        if (srOverlay) srOverlay.style.display = 'none';
        const arOverlay = document.getElementById('accountRequestsOverlay');
        if (arOverlay) arOverlay.style.display = 'none';
        const wpOverlay = document.getElementById('workerProfileOverlay');
        if (wpOverlay) wpOverlay.style.display = 'none';
        const spOverlay = document.getElementById('studentProfilePage');
        if (spOverlay) spOverlay.style.display = 'none';
        const upOverlay = document.getElementById('userProfilePage');
        if (upOverlay) upOverlay.style.display = 'none';
        const vfOverlay = document.getElementById('visitorFeedPage');
        if (vfOverlay) vfOverlay.style.display = 'none';
        const apOverlay = document.getElementById('authorProfileOverlay');
        if (apOverlay) apOverlay.style.display = 'none';

        if (target === 'menu') {
            if (typeof isMarketOpen !== 'undefined' && !isMarketOpen && typeof toggleMarketPage === 'function') {
                toggleMarketPage();
            }
            return;
        }
        if (target === 'space') {
            if (typeof isJobsOpen !== 'undefined' && !isJobsOpen && typeof toggleJobsPage === 'function') {
                toggleJobsPage();
            }
            return;
        }

        if (typeof isMarketOpen !== 'undefined') isMarketOpen = false;
        if (typeof isJobsOpen !== 'undefined') isJobsOpen = false;
        const mp = document.getElementById('marketMatrixPage');
        if (mp) mp.style.display = 'none';
        const jp = document.getElementById('jobsMatrixPage');
        if (jp) jp.style.display = 'none';
        const sp = document.getElementById('socialMediaPage');
        if (sp) sp.style.display = 'flex';
        const mh = document.getElementById('mainHeader');
        if (mh) mh.classList.remove('hidden');

        if (typeof filterFeed === 'function') {
            const mainFooterItems = document.querySelectorAll('footer.fixed-footer:not(#accountFeedFooter):not(#voiFixedFooter):not(#playgroundFixedFooter) .footer-item');
            const idx = target === 'image' ? 0 : target === 'video' ? 1 : 2;
            const btn = mainFooterItems[idx] || null;
            filterFeed(target, btn);
        }
    };

    window.openViewOnlyImagesPage = async function (category, title) {
        voiActiveCategory = String(category || 'library').trim().toLowerCase() || 'library';
        const page = document.getElementById('viewOnlyImagesPage');
        const titleEl = document.getElementById('voiPageTitle');
        const footerEl = document.getElementById('voiFixedFooter');
        const fabEl = document.getElementById('voiFabAddBtn');
        const showFooter = (voiActiveCategory === 'free' || voiActiveCategory === 'to-let');
        if (titleEl) titleEl.textContent = String(title || voiActiveCategory).toUpperCase();
        if (footerEl) footerEl.style.display = showFooter ? 'flex' : 'none';
        if (fabEl) fabEl.style.bottom = showFooter ? '82px' : '24px';
        if (page) page.style.display = 'block';
        await window.loadViewOnlyImages(voiActiveCategory);
    };

    window.closeViewOnlyImagesPage = function () {
        const page = document.getElementById('viewOnlyImagesPage');
        if (page) page.style.display = 'none';
    };

    window.syncViewOnlyImagesIntoImageFeed = async function () {
        const feedEl = document.getElementById('socialFeed');
        if (!feedEl) return;
        const categories = ['library', 'to-let', 'free'];
        try {
            const results = await Promise.all(
                categories.map(cat =>
                    fetch('/api/view-only-images?category=' + encodeURIComponent(cat), {
                        credentials: 'include',
                        cache: 'no-store',
                    })
                        .then(r => (r.ok ? r.json() : null))
                        .then(j => (Array.isArray(j?.data) ? j.data : []))
                        .catch(() => [])
                )
            );
            const allRows = results.flat().filter(r => r && r.image_url);
            allRows.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());

            feedEl.querySelectorAll('.social-post-card[data-voi-image-feed="true"]').forEach(el => el.remove());
            const isImageMode = feedEl.classList.contains('matrix-grid') && document.getElementById('imageHeaderIcon')?.style.display === 'block';
            const frag = document.createDocumentFragment();
            allRows.forEach(row => {
                const card = document.createElement('div');
                card.className = 'social-post-card';
                card.dataset.type = 'image';
                card.dataset.types = 'image';
                card.dataset.voiImageFeed = 'true';
                card.dataset.postId = 'voi-' + String(row.id || Math.random().toString(36).slice(2));
                card.style.display = isImageMode ? 'flex' : 'none';
                card.innerHTML =
                    '<div class="post-header">' +
                        '<div class="post-avatar"><img src="/default-avatar.png" alt="INFINITY" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block;"></div>' +
                        '<div class="post-author-info"><h4>' + String(row.category || 'library').toUpperCase() + '</h4><span>' + new Date(row.created_at || Date.now()).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase() + '</span></div>' +
                    '</div>' +
                    '<div class="post-media-container"><img src="' + String(row.image_url).replace(/"/g, '&quot;') + '" alt="Image"></div>';
                frag.appendChild(card);
            });
            feedEl.appendChild(frag);
        } catch {}
    };

    window.loadViewOnlyImages = async function (category) {
        const grid = document.getElementById('voiImagesGrid');
        const emptyEl = document.getElementById('voiEmptyState');
        if (!grid) return;
        const cat = String(category || 'library').trim().toLowerCase() || 'library';
        const isNineSixteenFeed = (cat === 'to-let' || cat === 'free');
        grid.style.gridTemplateColumns = isNineSixteenFeed ? 'repeat(3, 1fr)' : 'repeat(2, 1fr)';
        grid.style.gap = isNineSixteenFeed ? '2px' : '10px';
        grid.style.padding = isNineSixteenFeed ? '2px' : '12px';
        grid.innerHTML = '';
        if (emptyEl) {
            emptyEl.textContent = 'Loading...';
            emptyEl.style.display = 'block';
        }
        try {
            const res = await fetch('/api/view-only-images?category=' + encodeURIComponent(category || 'library'), {
                credentials: 'include',
                cache: 'no-store',
            });
            const json = await res.json().catch(() => ({}));
            const rows = Array.isArray(json?.data) ? json.data : [];
            if (!rows.length) {
                if (emptyEl) {
                    emptyEl.textContent = 'No view-only images yet. Tap + to upload.';
                    emptyEl.style.display = 'block';
                }
                return;
            }
            if (emptyEl) emptyEl.style.display = 'none';
            rows.forEach(row => {
                if (!row?.image_url) return;
                const card = document.createElement('div');
                card.className = 'voi-image-card';
                card.dataset.voiCategory = String(row.category || category || 'library').toLowerCase();
                card.dataset.voiFileUrl = row.file_url ? String(row.file_url) : '';
                card.style.cssText = isNineSixteenFeed ? 'position:relative;width:100%;aspect-ratio:9/16;border-radius:0;overflow:hidden;border:none;background:#050508;cursor:pointer;' : 'position:relative;width:100%;aspect-ratio:9/16;border-radius:12px;overflow:hidden;border:1px solid rgba(0,240,255,0.28);background:#0a0e16;cursor:pointer;';
                const img = document.createElement('img');
                img.src = row.image_url;
                img.alt = 'View-only image';
                img.loading = 'eager';
                img.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;';
                card.appendChild(img);
                card.onclick = () => {
                    mediaListItems = Array.from(grid.querySelectorAll('.voi-image-card'));
                    currentMediaIndex = Math.max(0, mediaListItems.indexOf(card));
                    const selectBtn = document.getElementById('fullScreenSelectBtn');
                    if (selectBtn) selectBtn.style.display = 'none';
                    if (typeof renderFullScreenMedia === 'function') renderFullScreenMedia();
                    const viewer = document.getElementById('fullScreenViewer');
                    if (viewer) {
                        viewer.style.display = 'flex';
                        document.body.style.overflow = 'hidden';
                    }
                };
                grid.appendChild(card);
            });
        } catch {
            if (emptyEl) {
                emptyEl.textContent = 'Failed to load images.';
                emptyEl.style.display = 'block';
            }
        }
    };

    window.openViewOnlyUploadModal = function () {
        voiSelectedFiles = [];
        const urlGroup = document.getElementById('voiBookFileUrlGroup');
        const urlInp = document.getElementById('voiBookFileUrlInput');
        if (urlGroup) urlGroup.style.display = (voiActiveCategory === 'library') ? 'block' : 'none';
        if (urlInp) urlInp.value = '';
        const inp = document.getElementById('voiFileInput');
        if (inp) inp.value = '';
        const prev = document.getElementById('voiSelectedPreview');
        if (prev) {
            prev.innerHTML = '';
            prev.style.display = 'none';
        }
        const modal = document.getElementById('viewOnlyUploadModal');
        if (modal) modal.style.display = 'flex';
    };

    window.closeViewOnlyUploadModal = function () {
        const modal = document.getElementById('viewOnlyUploadModal');
        if (modal) modal.style.display = 'none';
    };

    window.handleViewOnlyFileSelection = function (input) {
        const files = Array.from(input?.files || []).filter(f => f && f.type && f.type.startsWith('image/'));
        voiSelectedFiles = files;
        const prev = document.getElementById('voiSelectedPreview');
        if (!prev) return;
        prev.innerHTML = '';
        if (!files.length) {
            prev.style.display = 'none';
            return;
        }
        prev.style.display = 'grid';
        files.forEach(file => {
            const box = document.createElement('div');
            box.style.cssText = 'width:100%;aspect-ratio:9/16;border-radius:8px;overflow:hidden;border:1px solid rgba(0,240,255,0.3);background:#05080f;';
            const img = document.createElement('img');
            img.src = URL.createObjectURL(file);
            img.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;';
            box.appendChild(img);
            prev.appendChild(box);
        });
    };

    window.submitViewOnlyImagesUpload = async function () {
        if (!voiSelectedFiles.length) {
            alert('Please choose at least one image.');
            return;
        }
        const btn = document.getElementById('voiUploadSubmitBtn');
        if (btn) {
            btn.disabled = true;
            btn.textContent = 'Uploading...';
        }
        try {
            const uploadedUrls = [];
            for (const file of voiSelectedFiles) {
                const url = typeof window.uploadImageToImgBB === 'function'
                    ? await window.uploadImageToImgBB(file, 'view-only')
                    : '';
                if (url) uploadedUrls.push(url);
            }
            if (!uploadedUrls.length) {
                alert('Image upload failed. Please try again.');
                return;
            }
            const res = await fetch('/api/view-only-images', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    category: voiActiveCategory || 'library',
                    image_urls: uploadedUrls,
                    file_url: (voiActiveCategory === 'library' ? (document.getElementById('voiBookFileUrlInput')?.value.trim() || null) : null),
                }),
            });
            if (res.ok) {
                window.closeViewOnlyUploadModal();
                await window.loadViewOnlyImages(voiActiveCategory || 'library');
                if (typeof window.syncViewOnlyImagesIntoImageFeed === 'function') {
                    void window.syncViewOnlyImagesIntoImageFeed();
                }
            } else {
                alert('Failed to save uploaded images to database.');
            }
        } catch {
            alert('Network error uploading images.');
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = 'Upload';
            }
        }
    };

    window.downloadLibraryBookFromFullScreen = function () {
        const card = (typeof mediaListItems !== 'undefined' && typeof currentMediaIndex !== 'undefined')
            ? mediaListItems[currentMediaIndex]
            : null;
        const fileUrl = card?.dataset?.voiFileUrl ? String(card.dataset.voiFileUrl).trim() : '';
        if (!fileUrl) return;
        const a = document.createElement('a');
        a.href = fileUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.setAttribute('download', '');
        document.body.appendChild(a);
        a.click();
        a.remove();
    };

    let sqActiveQuestionId = '';
    let sqQuestionsList = [];
    let sqCurrentIndex = 0;

    function formatSqDate(isoStr) {
        try {
            const d = isoStr ? new Date(isoStr) : new Date();
            const day = String(d.getDate()).padStart(2, '0');
            const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
            return `${day} ${months[d.getMonth()]} ${d.getFullYear()}`;
        } catch {
            return 'TODAY';
        }
    }

    function buildSqActionRowHtml() {
        return `
            <div class="post-actions" style="margin-top: 10px; padding-top: 8px;">
                <div class="action-group-left">
                    <button type="button" class="action-btn" onclick="toggleLike(this)"><i class="fa-regular fa-heart"></i><span class="action-count">0</span></button>
                    <button type="button" class="action-btn" onclick="openPostComments(this.closest('.social-post-card'), this)"><i class="fa-regular fa-comment"></i><span class="action-count">0</span></button>
                    <button type="button" class="action-btn" onclick="toggleRepost(this)"><i class="fa-solid fa-retweet"></i><span class="action-count">0</span></button>
                </div>
                <div class="action-group-right">
                    <button type="button" class="action-btn" onclick="handlePostContactAction('phone', this)" title="Phone"><i class="fa-solid fa-phone"></i></button>
                    <button type="button" class="action-btn" onclick="handlePostContactAction('email', this)" title="Mail"><i class="fa-solid fa-envelope"></i></button>
                    <button type="button" class="action-btn" onclick="handlePostContactAction('location', this)" title="Location"><i class="fa-solid fa-location-dot"></i></button>
                    <button type="button" class="action-btn" onclick="handlePostContactAction('whatsapp', this)" title="WhatsApp"><i class="fa-brands fa-whatsapp"></i></button>
                    <button type="button" class="action-btn" onclick="sharePost(this)" title="Share"><i class="fa-regular fa-paper-plane"></i></button>
                    <button type="button" class="action-btn" onclick="downloadPostMedia(this)" title="Download"><i class="fa-solid fa-download"></i></button>
                </div>
            </div>
        `;
    }

    function buildSqAvatarHtml(name, avatarUrl) {
        const src = avatarUrl || '/default-avatar.png';
        return `<div class="post-avatar" style="border-radius: 6px; overflow: hidden;"><img src="${escapeHtml(src)}" alt="" style="width: 100%; height: 100%; object-fit: cover; display: block;" /></div>`;
    }

    window.openStudentQuestionsPage = async function () {
        const spBar = document.getElementById('spCarouselFooterBar');
        if (spBar) spBar.style.display = 'none';
        const page = document.getElementById('studentQuestionsPage');
        if (page) page.style.display = 'block';
        const ff = document.querySelector('.fixed-footer');
        if (ff) ff.style.display = 'flex';
        sqCurrentIndex = 0;
        await window.loadStudentQuestions();
    };

    window.closeStudentQuestionsPage = function () {
        const page = document.getElementById('studentQuestionsPage');
        if (page) page.style.display = 'none';
        const spBar = document.getElementById('spCarouselFooterBar');
        if (spBar) spBar.style.display = 'flex';
    };

    window.renderStudentQuestionCarouselDots = function () {
        const bar = document.getElementById('sqCarouselFooterBar');
        const pill = document.getElementById('sqCarouselDotsPill');
        if (!bar || !pill) return;
        if (sqQuestionsList.length <= 1) {
            bar.style.display = 'none';
            pill.innerHTML = '';
            return;
        }
        bar.style.display = 'flex';
        pill.innerHTML = '';
        sqQuestionsList.forEach((_, idx) => {
            const dot = document.createElement('button');
            dot.type = 'button';
            dot.className = 'sp-carousel-dot' + (idx === sqCurrentIndex ? ' active' : '');
            dot.setAttribute('aria-label', 'Question ' + (idx + 1));
            dot.onclick = () => window.goToStudentQuestion(idx);
            pill.appendChild(dot);
        });
    };

    window.goToStudentQuestion = function (idx) {
        if (!sqQuestionsList.length) return;
        sqCurrentIndex = Math.max(0, Math.min(sqQuestionsList.length - 1, Number(idx) || 0));
        window.renderActiveStudentQuestion();
    };

    window.stepStudentQuestion = function (delta) {
        window.goToStudentQuestion(sqCurrentIndex + (Number(delta) || 0));
    };

    window.renderActiveStudentQuestion = function () {
        const feed = document.getElementById('sqQuestionsFeed');
        const emptyEl = document.getElementById('sqEmptyState');
        if (!feed) return;
        feed.innerHTML = '';
        if (!sqQuestionsList.length) {
            if (emptyEl) {
                emptyEl.textContent = 'No questions yet. Tap + ASK to post a question!';
                emptyEl.style.display = 'block';
            }
            window.renderStudentQuestionCarouselDots();
            return;
        }
        if (emptyEl) emptyEl.style.display = 'none';
        if (sqCurrentIndex >= sqQuestionsList.length) sqCurrentIndex = sqQuestionsList.length - 1;
        if (sqCurrentIndex < 0) sqCurrentIndex = 0;

        const q = sqQuestionsList[sqCurrentIndex];
        [q].forEach(q => {
                const threadWrap = document.createElement('div');
                threadWrap.style.cssText = 'border-bottom: 1px solid rgba(255,255,255,0.16); padding-bottom: 16px;';

                const qName = String(q.author_name || 'NAME OF THE STUDENT').toUpperCase();
                const qUser = String(q.author_username || '@STUDENT').toUpperCase();
                const qDate = formatSqDate(q.created_at);

                const qCard = document.createElement('div');
                qCard.className = 'social-post-card';
                qCard.dataset.authorId = q.author_id || '';
                qCard.style.cssText = 'border-bottom: none; padding-bottom: 6px;';
                qCard.innerHTML = `
                    <div class="post-header" style="align-items: center;">
                        ${buildSqAvatarHtml(qName, q.author_avatar)}
                        <div class="post-author-info" style="flex: 1; min-width: 0;">
                            <h4 style="font-weight: 800; color: #ffffff; margin: 0;">${escapeHtml(qName)}</h4>
                            <div style="font-size: 0.78rem; margin-top: 2px;">
                                <span style="color: #facc15; font-weight: 700;">${escapeHtml(qUser)}</span>
                                <span style="color: #94a3b8; margin-left: 8px;">${escapeHtml(qDate)}</span>
                            </div>
                        </div>
                        <button type="button" class="sq-answer-btn" style="background: rgba(0, 240, 255, 0.08); border: 1px solid #00f0ff; border-radius: 6px; color: #00f0ff; padding: 5px 10px; font-size: 0.78rem; font-weight: 800; cursor: pointer; flex-shrink: 0;">+ ANSWER</button>
                    </div>
                    <div style="margin-top: 8px; padding: 12px 14px; border: 1px dashed rgba(0, 240, 255, 0.38); border-radius: 8px; background: rgba(0, 240, 255, 0.04); font-size: 1.08rem; font-weight: 800; color: #ffffff; white-space: pre-wrap; line-height: 1.4;">${escapeHtml(q.question_text || '')}</div>
                    ${buildSqActionRowHtml()}
                `;
                const ansBtn = qCard.querySelector('.sq-answer-btn');
                if (ansBtn) {
                    ansBtn.onclick = () => window.openStudentAnswerModal(q.id, q.question_text || '');
                }
                threadWrap.appendChild(qCard);

                const answers = Array.isArray(q.answers) ? q.answers : [];
                if (answers.length > 0) {
                    const answersThread = document.createElement('div');
                    answersThread.style.cssText = 'position: relative; margin-left: 16px; padding-left: 22px; border-left: 2px solid rgba(255,255,255,0.85); display: flex; flex-direction: column; gap: 10px; margin-top: 6px;';

                    answers.forEach(ans => {
                        const aName = String(ans.author_name || 'NAME OF THE STUDENT').toUpperCase();
                        const aUser = String(ans.author_username || '@STUDENT').toUpperCase();
                        const aDate = formatSqDate(ans.created_at);

                        const aRow = document.createElement('div');
                        aRow.className = 'social-post-card';
                        aRow.dataset.authorId = ans.author_id || '';
                        aRow.style.cssText = 'position: relative; border-top: 1px solid rgba(255,255,255,0.45); border-bottom: none; padding-top: 10px; padding-bottom: 4px;';
                        aRow.innerHTML = `
                            <span aria-hidden="true" style="position: absolute; left: -24px; top: 38px; color: #ffffff; font-size: 1.05rem; font-weight: 800; line-height: 1;">&#8594;</span>
                            <div class="post-header" style="align-items: center;">
                                ${buildSqAvatarHtml(aName, ans.author_avatar)}
                                <div class="post-author-info" style="flex: 1; min-width: 0;">
                                    <h4 style="font-weight: 800; color: #ffffff; margin: 0; font-size: 0.92rem;">${escapeHtml(aName)}</h4>
                                    <div style="font-size: 0.72rem; margin-top: 2px;">
                                        <span style="color: #facc15; font-weight: 700;">${escapeHtml(aUser)}</span>
                                        <span style="color: #94a3b8; margin-left: 8px;">${escapeHtml(aDate)}</span>
                                    </div>
                                </div>
                            </div>
                            <div style="margin-top: 6px; font-size: 0.95rem; color: rgba(255,255,255,0.92); white-space: pre-wrap; line-height: 1.45;">${escapeHtml(ans.answer_text || '')}</div>
                            ${buildSqActionRowHtml()}
                        `;
                        answersThread.appendChild(aRow);
                    });

                    threadWrap.appendChild(answersThread);
                }

                feed.appendChild(threadWrap);
        });
        window.renderStudentQuestionCarouselDots();
        const page = document.getElementById('studentQuestionsPage');
        if (page) page.scrollTop = 0;
    };

    window.loadStudentQuestions = async function () {
        const feed = document.getElementById('sqQuestionsFeed');
        const emptyEl = document.getElementById('sqEmptyState');
        if (feed) feed.innerHTML = '';
        if (emptyEl) {
            emptyEl.textContent = 'Loading questions...';
            emptyEl.style.display = 'block';
        }
        try {
            const res = await fetch('/api/student/questions', { credentials: 'include', cache: 'no-store' });
            const json = await res.json().catch(() => ({}));
            sqQuestionsList = Array.isArray(json?.data) ? json.data : [];
            window.renderActiveStudentQuestion();
        } catch {
            sqQuestionsList = [];
            window.renderStudentQuestionCarouselDots();
            if (emptyEl) {
                emptyEl.textContent = 'Failed to load questions.';
                emptyEl.style.display = 'block';
            }
        }
    };

    window.openStudentAskModal = function () {
        const inp = document.getElementById('sqAskInput');
        if (inp) inp.value = '';
        const modal = document.getElementById('sqAskModal');
        if (modal) modal.style.display = 'flex';
        if (inp) setTimeout(() => inp.focus(), 40);
    };

    window.closeStudentAskModal = function () {
        const modal = document.getElementById('sqAskModal');
        if (modal) modal.style.display = 'none';
    };

    window.submitStudentQuestion = async function () {
        const inp = document.getElementById('sqAskInput');
        const text = inp?.value.trim() || '';
        if (!text) {
            alert('Please write a question.');
            return;
        }
        const btn = document.getElementById('sqAskSubmitBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Posting...'; }
        try {
            const uid = getActiveStudentUserId();
            const res = await fetch('/api/student/questions', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    question_text: text,
                    author_id: uid || undefined,
                }),
            });
            if (res.ok) {
                window.closeStudentAskModal();
                sqCurrentIndex = 0;
                await window.loadStudentQuestions();
            } else {
                alert('Please sign in to post a question.');
            }
        } catch {
            alert('Network error posting question.');
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Post Question'; }
        }
    };

    window.openStudentAnswerModal = function (questionId, questionText) {
        sqActiveQuestionId = String(questionId || '');
        const prev = document.getElementById('sqAnswerQuestionPreview');
        if (prev) prev.textContent = String(questionText || '');
        const inp = document.getElementById('sqAnswerInput');
        if (inp) inp.value = '';
        const modal = document.getElementById('sqAnswerModal');
        if (modal) modal.style.display = 'flex';
        if (inp) setTimeout(() => inp.focus(), 40);
    };

    window.closeStudentAnswerModal = function () {
        const modal = document.getElementById('sqAnswerModal');
        if (modal) modal.style.display = 'none';
        sqActiveQuestionId = '';
    };

    window.submitStudentAnswer = async function () {
        if (!sqActiveQuestionId) return;
        const inp = document.getElementById('sqAnswerInput');
        const text = inp?.value.trim() || '';
        if (!text) {
            alert('Please write an answer.');
            return;
        }
        const btn = document.getElementById('sqAnswerSubmitBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Posting...'; }
        try {
            const uid = getActiveStudentUserId();
            const res = await fetch('/api/student/questions', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    question_id: sqActiveQuestionId,
                    answer_text: text,
                    author_id: uid || undefined,
                }),
            });
            if (res.ok) {
                window.closeStudentAnswerModal();
                await window.loadStudentQuestions();
            } else {
                alert('Please sign in to post an answer.');
            }
        } catch {
            alert('Network error posting answer.');
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Post Answer'; }
        }
    };

    window.goHomeFromBusinessProfile = function () {
        if (typeof closeAllAppOverlaysForFooter === 'function') {
            closeAllAppOverlaysForFooter();
        }
        const ap = document.getElementById('authorProfileOverlay');
        if (ap) ap.style.display = 'none';
        const up = document.getElementById('userProfilePage');
        if (up) up.style.display = 'none';
        const pp = document.getElementById('personalProfilePage');
        if (pp) pp.style.display = 'none';
        const homeBtn = document.querySelector('.fixed-footer .footer-item[onclick*="filterFeed(\'all\'"]') || document.querySelectorAll('.fixed-footer .footer-item')[2];
        if (typeof filterFeed === 'function') {
            filterFeed('all', homeBtn || null);
        } else {
            const sp = document.getElementById('socialMediaPage');
            if (sp) sp.style.display = 'flex';
            const sf = document.getElementById('socialFeed');
            if (sf) sf.style.display = 'flex';
            const mh = document.getElementById('mainHeader');
            if (mh) mh.classList.remove('hidden');
            const ff = document.querySelector('.fixed-footer');
            if (ff) ff.style.display = 'flex';
            activeView = 'home';
        }
        window.scrollTo(0, 0);
    };


    // Immediately insert an optimistic clone into the owner's live profile feed DOM on publish
    window.syncOptimisticPostToProfileFeeds = function (sourceCard) {
        if (!sourceCard || typeof sourceCard.cloneNode !== 'function') return '';
        let optId = String(sourceCard.dataset.optimisticPublishId || '').trim();
        if (!optId) {
            optId = 'opt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
            sourceCard.dataset.optimisticPublishId = optId;
        }
        const postAuthorId = String(sourceCard.dataset.authorId || '').trim();

        const prependClone = (feedEl, targetDoc) => {
            if (!feedEl) return;
            if (feedEl.querySelector('.social-post-card[data-optimistic-publish-id="' + optId + '"]')) return;
            const cloned = sourceCard.cloneNode(true);
            cloned.dataset.optimisticPublishId = optId;
            cloned.style.display = 'flex';
            const node = (targetDoc && targetDoc !== document) ? targetDoc.importNode(cloned, true) : cloned;
            feedEl.prepend(node);
        };

        const userFeed = document.getElementById('userFeed');
        if (userFeed) {
            prependClone(userFeed, document);
            if (typeof window.syncProfileFeedEmptyState === 'function') {
                window.syncProfileFeedEmptyState(userFeed, window.getActiveProfileFeedTab ? window.getActiveProfileFeedTab('#userFeedSection') : 'all', false);
            }
        }

        const spFeed = document.getElementById('spPostsFeed');
        if (spFeed) {
            prependClone(spFeed, document);
            if (typeof window.syncProfileFeedEmptyState === 'function') {
                window.syncProfileFeedEmptyState(spFeed, window.getActiveProfileFeedTab ? window.getActiveProfileFeedTab('#spFeedSection') : 'all', false);
            }
        }

        try {
            const wFrame = document.getElementById('workerProfileFrame');
            const wDoc = wFrame && (wFrame.contentDocument || (wFrame.contentWindow && wFrame.contentWindow.document));
            const wWin = wFrame && wFrame.contentWindow;
            if (wDoc && wWin && !wWin.__INFINITY_READONLY_WORKER__) {
                const wFeed = wDoc.getElementById('workerUserFeed');
                const wUid = (typeof wWin.getActiveWorkerUserId === 'function') ? String(wWin.getActiveWorkerUserId() || '').trim() : '';
                if (wFeed && (!postAuthorId || !wUid || wUid === postAuthorId)) {
                    prependClone(wFeed, wDoc);
                }
            }
        } catch {}

        return optId;
    };

    // Sync newly published Home feed post directly into the owner's respective profile feed DOM
    window.syncPublishedPostToProfileFeeds = function (post, optimisticId) {
        if (!post || !post.id || typeof buildDbPostCard !== 'function') return;
        const pid = String(post.id).trim();
        const optId = String(optimisticId || '').trim();
        const postAuthorId = String(post.author?.id || post.author_id || '').trim();
        if (!pid) return;

        const prependIfMissing = (feedEl, targetDoc) => {
            if (!feedEl) return;
            const existingOpt = optId ? feedEl.querySelector('.social-post-card[data-optimistic-publish-id="' + optId.replace(/"/g, '') + '"]') : null;
            if (feedEl.querySelector('.social-post-card[data-post-id="' + pid.replace(/"/g, '') + '"]')) {
                if (existingOpt) existingOpt.remove();
                return;
            }
            const built = buildDbPostCard(post);
            if (!built) return;
            built.dataset.dbSynced = 'true';
            built.style.display = 'flex';
            const node = (targetDoc && targetDoc !== document) ? targetDoc.importNode(built, true) : built;
            if (existingOpt) {
                existingOpt.replaceWith(node);
            } else {
                feedEl.prepend(node);
            }
        };

        // 1. User / Business profile feed (#userFeed)
        const userFeed = document.getElementById('userFeed');
        if (userFeed) {
            prependIfMissing(userFeed, document);
            if (typeof window.syncProfileFeedEmptyState === 'function') {
                window.syncProfileFeedEmptyState(userFeed, window.getActiveProfileFeedTab ? window.getActiveProfileFeedTab('#userFeedSection') : 'all', false);
            }
        }

        // 2. Student profile feed (#spPostsFeed)
        const spFeed = document.getElementById('spPostsFeed');
        if (spFeed) {
            prependIfMissing(spFeed, document);
            if (typeof window.syncProfileFeedEmptyState === 'function') {
                window.syncProfileFeedEmptyState(spFeed, window.getActiveProfileFeedTab ? window.getActiveProfileFeedTab('#spFeedSection') : 'all', false);
            }
        }

        // 3. Worker profile iframe feed (#workerUserFeed) if same-origin & owner matches
        try {
            const wFrame = document.getElementById('workerProfileFrame');
            const wDoc = wFrame && (wFrame.contentDocument || (wFrame.contentWindow && wFrame.contentWindow.document));
            const wWin = wFrame && wFrame.contentWindow;
            if (wDoc && wWin && !wWin.__INFINITY_READONLY_WORKER__) {
                const wFeed = wDoc.getElementById('workerUserFeed');
                const wUid = (typeof wWin.getActiveWorkerUserId === 'function') ? String(wWin.getActiveWorkerUserId() || '').trim() : '';
                if (wFeed && (!postAuthorId || !wUid || wUid === postAuthorId)) {
                    prependIfMissing(wFeed, wDoc);
                }
            }
        } catch {}
    };

    
    // ── ACCOUNT FEEDS 3-ICON FOOTER SYNC (ALL ACCOUNTS: OWNER + VIEWING OTHERS; INFO PAGES UNTOUCHED) ──
    window.syncAccountFeedFooter = function () {
        const accountFooter = document.getElementById('accountFeedFooter');
        const mainFooter = document.querySelector('.fixed-footer:not(#accountFeedFooter)');
        if (!accountFooter) return;

        const isShown = (el) => {
            if (!el) return false;
            const cs = window.getComputedStyle(el);
            return cs.display !== 'none' && cs.visibility !== 'hidden';
        };

        const userPage = document.getElementById('userProfilePage');
        const userFeed = document.getElementById('userFeedSection');
        const infoHub = document.getElementById('allInfoHubOverlay');
        const studentPage = document.getElementById('studentProfilePage');
        const studentFeed = document.getElementById('spFeedSection');
        const authorOverlay = document.getElementById('authorProfileOverlay');
        const authorFeed = document.getElementById('apFeedSection');
        const visitorFeed = document.getElementById('visitorFeedPage');

        const isInfoHubOpen = isShown(infoHub);
        const isUserFeedInsideInfoHub = Boolean(isInfoHubOpen && userFeed && infoHub.contains(userFeed) && isShown(userFeed));
        const showAccountFeedFooter = isInfoHubOpen
            ? isUserFeedInsideInfoHub
            : (
                (isShown(userPage) && isShown(userFeed)) ||
                (isShown(studentPage) && isShown(studentFeed)) ||
                (isShown(authorOverlay) && isShown(authorFeed)) ||
                isShown(visitorFeed)
            );

        const pinnedCard = document.getElementById('homePinnedWelcomeCard');
        if (pinnedCard) {
            const anyAccountOrOverlayOpen =
                isShown(userPage) ||
                isShown(infoHub) ||
                isShown(studentPage) ||
                isShown(authorOverlay) ||
                isShown(visitorFeed) ||
                isShown(document.getElementById('workerProfileOverlay')) ||
                isShown(document.getElementById('marketMatrixPage')) ||
                isShown(document.getElementById('jobsMatrixPage')) ||
                isShown(document.getElementById('homeJobsHubPage'));
            pinnedCard.style.setProperty('display', anyAccountOrOverlayOpen ? 'none' : 'flex', 'important');
        }

        if (showAccountFeedFooter) {
            accountFooter.style.setProperty('display', 'flex', 'important');
            accountFooter.style.setProperty('z-index', '4800', 'important');
            accountFooter.style.setProperty('justify-content', 'space-between', 'important');
            accountFooter.style.setProperty('padding', '0 22px', 'important');
            if (mainFooter) mainFooter.style.setProperty('display', 'none', 'important');
        } else {
            accountFooter.style.setProperty('display', 'none', 'important');
            const userInfo = document.getElementById('userInfoSection');
            const isBusinessInfoOpen = (isShown(userPage) && isShown(userInfo)) || isInfoHubOpen;
            if (isBusinessInfoOpen) {
                // Keep Business INFO's own Home | Staff | Products | Services | Vacancies footer visible
                if (mainFooter) mainFooter.style.setProperty('display', 'none', 'important');
            } else if (mainFooter && !document.body.classList.contains('viewing-other-profile')) {
                mainFooter.style.removeProperty('display');
            }
        }
    };

    (function initAccountFeedFooterObserver() {
        let scheduled = false;
        const scheduleSync = () => {
            if (scheduled) return;
            scheduled = true;
            requestAnimationFrame(() => {
                scheduled = false;
                if (typeof window.syncAccountFeedFooter === 'function') {
                    window.syncAccountFeedFooter();
                }
            });
        };
        const idsToWatch = [
            'userProfilePage',
            'userFeedSection',
            'userInfoSection',
            'allInfoHubOverlay',
            'studentProfilePage',
            'spFeedSection',
            'spInfoSection',
            'authorProfileOverlay',
            'apFeedSection',
            'apInfoSection',
            'visitorFeedPage',
            'socialMediaPage',
            'workerProfileOverlay'
        ];
        const attach = () => {
            scheduleSync();
            const obs = new MutationObserver(scheduleSync);
            if (document.body) {
                obs.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] });
            }
            idsToWatch.forEach(id => {
                const el = document.getElementById(id);
                if (el) obs.observe(el, { attributes: true, attributeFilter: ['style', 'class'] });
            });
            // Watch DOM moves of #userFeedSection inside #allInfoHubOverlay .main-container
            const hubMain = document.querySelector('#allInfoHubOverlay .main-container');
            if (hubMain) obs.observe(hubMain, { childList: true });
        };
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', attach, { once: true });
        } else {
            attach();
        }
        window.addEventListener('load', scheduleSync, { once: true });
    })();

    window.navigateToHomeFromAccountFeed = function () {
        if (typeof closeAllAppOverlaysForFooter === 'function') {
            closeAllAppOverlaysForFooter();
        }
        ['userProfilePage', 'studentProfilePage', 'visitorFeedPage', 'marketMatrixPage', 'jobsMatrixPage', 'workerProfileOverlay', 'authorProfileOverlay', 'allInfoHubOverlay'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
        document.body.classList.remove('viewing-other-profile');
        const mainHeader = document.getElementById('mainHeader');
        if (mainHeader) mainHeader.classList.remove('hidden');
        const socialPage = document.getElementById('socialMediaPage');
        if (socialPage) socialPage.style.display = 'flex';
        if (typeof filterFeed === 'function') {
            const homeBtn = document.querySelector('.fixed-footer:not(#accountFeedFooter) .footer-item:nth-child(3)');
            filterFeed('all', homeBtn || null);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };


// Copy/share clean Infinity profile link from contact icon row
window.copyInfinityProfileLink = async function (btnEl) {
    try {
        var doc = (btnEl && btnEl.ownerDocument) || document;
        var scope = btnEl && btnEl.closest
            ? (btnEl.closest('#userInfoSection, #userFeedSection, #spInfoMainPage, #apFeedSection, .profile-header-info, .profile-card-info, .worker-profile-info, .profile-info-section, .profile-details, [data-readonly="true"]') || doc)
            : doc;
        var handleEl = scope.querySelector ? scope.querySelector('.profile-handle') : null;
        if (!handleEl && btnEl && btnEl.parentElement) {
            var p = btnEl.parentElement;
            for (var i = 0; i < 4 && p && !handleEl; i++) {
                handleEl = p.querySelector ? p.querySelector('.profile-handle') : null;
                p = p.parentElement;
            }
        }
        if (!handleEl) {
            handleEl = doc.getElementById('display-prof-username')
                || doc.getElementById('spHandle')
                || doc.getElementById('workerInfoHandle')
                || doc.getElementById('workerFeedHandle')
                || doc.getElementById('apAuthorHandle');
        }
        var raw = (handleEl && handleEl.textContent) ? handleEl.textContent.trim() : '';
        var clean = raw.replace(/^(?:♾️|♾|∞|@|\s)+/u, '').replace(/\s+/g, '');
        if (!clean || clean === 'username' || clean === 'student' || clean === 'worker') {
            var savedUser = '';
            try {
                savedUser = (window.currentUser && window.currentUser.username)
                    || (window.sessionUser && window.sessionUser.username)
                    || '';
            } catch (_) {}
            if (savedUser) {
                clean = String(savedUser).trim().replace(/^(?:♾️|♾|∞|@|\s)+/u, '').replace(/\s+/g, '');
            }
        }
        if (!clean) {
            if (window.showToast) window.showToast('Profile link not ready yet');
            return;
        }
        var url = window.location.origin + '/' + encodeURIComponent(clean);

        var showFeedback = function (msg) {
            try {
                var icon = btnEl && btnEl.querySelector ? btnEl.querySelector('i') : null;
                if (icon) {
                    var prev = icon.className;
                    icon.className = 'fa-solid fa-check';
                    btnEl.style.color = '#00ff9d';
                    btnEl.style.borderColor = '#00ff9d';
                    setTimeout(function () {
                        icon.className = prev;
                        btnEl.style.color = '';
                        btnEl.style.borderColor = '';
                    }, 1600);
                }
            } catch (_) {}
            try {
                var existing = document.getElementById('infinityLinkCopyToast');
                if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
                var toast = document.createElement('div');
                toast.id = 'infinityLinkCopyToast';
                toast.textContent = msg;
                toast.style.cssText = 'position:fixed;left:50%;bottom:84px;transform:translateX(-50%);z-index:999999;background:rgba(6,24,30,0.96);color:#00f0ff;border:1px solid #00f0ff;border-radius:999px;padding:9px 18px;font-size:13px;font-weight:700;letter-spacing:0.02em;box-shadow:0 6px 24px rgba(0,240,255,0.25);pointer-events:none;white-space:nowrap;max-width:90vw;overflow:hidden;text-overflow:ellipsis;';
                document.body.appendChild(toast);
                setTimeout(function () {
                    if (toast && toast.parentNode) toast.parentNode.removeChild(toast);
                }, 2200);
            } catch (_) {}
        };

        var copyToClipboard = async function (text) {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
                return true;
            }
            var ta = document.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', '');
            ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
            document.body.appendChild(ta);
            ta.select();
            ta.setSelectionRange(0, text.length);
            var ok = false;
            try { ok = document.execCommand('copy'); } catch (_) {}
            document.body.removeChild(ta);
            return ok;
        };

        if (navigator.share) {
            try {
                await navigator.share({
                    title: 'Infinity Profile - ∞' + clean,
                    text: 'Check out ∞' + clean + ' on Infinity',
                    url: url
                });
                showFeedback('Shared ' + url.replace(/^https?:\/\//, ''));
                return;
            } catch (shareErr) {
                if (shareErr && shareErr.name === 'AbortError') return;
            }
        }

        try {
            await copyToClipboard(url);
            showFeedback('Link copied: ' + url.replace(/^https?:\/\//, ''));
        } catch (_) {
            window.prompt('Copy Infinity Link:', url);
        }
    } catch (err) {
        console.error('copyInfinityProfileLink error:', err);
    }
};


// Extract the clean account owner username from a .social-post-card element
window.getPostAuthorCleanUsername = function (postCard) {
    try {
        if (!postCard) return '';
        var raw =
            (postCard.dataset && postCard.dataset.authorUsername) ||
            (postCard.querySelector('.post-username-info-btn') && postCard.querySelector('.post-username-info-btn').dataset && postCard.querySelector('.post-username-info-btn').dataset.username) ||
            (postCard.querySelector('.post-author-info h4 span') && postCard.querySelector('.post-author-info h4 span').textContent) ||
            (postCard.querySelector('.post-avatar-handle') && postCard.querySelector('.post-avatar-handle').textContent) ||
            '';
        var clean = String(raw || '')
            .trim()
            .replace(/^(?:♾️|♾|∞|@|\s)+/gu, '')
            .replace(/\s+/g, '');
        if (!clean) return '';
        var lower = clean.toLowerCase();
        if (lower === 'username' || lower === 'user' || lower === 'student' || lower === 'worker') return '';
        return clean;
    } catch (_) {
        return '';
    }
};

// Build /<username>/<post_id> (falls back to /<post_id> only if author username is unavailable)
window.buildInfinityPostUrlPath = function (postId, postCard) {
    var cleanId = String(postId || '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId)) return '';
    var owner = '';
    if (postCard && typeof window.getPostAuthorCleanUsername === 'function') {
        owner = window.getPostAuthorCleanUsername(postCard);
    }
    if (!owner) {
        var ov = document.getElementById('postCommentsOverlay');
        owner = String((ov && ov.dataset && ov.dataset.activePostUsername) || window.__activeCommentPostUsername || '').trim();
    }
    if (owner) {
        return '/' + encodeURIComponent(owner) + '/' + encodeURIComponent(cleanId);
    }
    return '/' + encodeURIComponent(cleanId);
};

// Copy / share direct post link: https://<origin>/<username>/<post_id>
window.copyActivePostShareLink = async function (btnEl) {
    try {
        var postCard = activeShareButton && activeShareButton.closest ? activeShareButton.closest('.social-post-card') : null;
        var postId = (postCard && postCard.dataset && postCard.dataset.postId) ? String(postCard.dataset.postId).trim() : '';
        if (!postId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(postId)) {
            if (window.showToast) window.showToast('Post link not available yet');
            return;
        }
        var postPath = window.buildInfinityPostUrlPath(postId, postCard);
        var url = window.location.origin + postPath;
        var author = (postCard.querySelector('.post-author-info h4')?.textContent || 'Infinity').trim();

        var showFeedback = function (msg) {
            try {
                if (btnEl) {
                    var prev = btnEl.innerHTML;
                    btnEl.innerHTML = '<i class="fa-solid fa-check"></i> LINK COPIED!';
                    setTimeout(function () { btnEl.innerHTML = prev; }, 1600);
                }
            } catch (_) {}
            try {
                var existing = document.getElementById('infinityLinkCopyToast');
                if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
                var toast = document.createElement('div');
                toast.id = 'infinityLinkCopyToast';
                toast.textContent = msg;
                toast.style.cssText = 'position:fixed;left:50%;bottom:84px;transform:translateX(-50%);z-index:999999;background:rgba(6,24,30,0.96);color:#00f0ff;border:1px solid #00f0ff;border-radius:999px;padding:9px 18px;font-size:13px;font-weight:700;letter-spacing:0.02em;box-shadow:0 6px 24px rgba(0,240,255,0.25);pointer-events:none;white-space:nowrap;max-width:90vw;overflow:hidden;text-overflow:ellipsis;';
                document.body.appendChild(toast);
                setTimeout(function () {
                    if (toast && toast.parentNode) toast.parentNode.removeChild(toast);
                }, 2200);
            } catch (_) {}
        };

        var copyToClipboard = async function (text) {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
                return true;
            }
            var ta = document.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', '');
            ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
            document.body.appendChild(ta);
            ta.select();
            ta.setSelectionRange(0, text.length);
            var ok = false;
            try { ok = document.execCommand('copy'); } catch (_) {}
            document.body.removeChild(ta);
            return ok;
        };

        if (navigator.share) {
            try {
                await navigator.share({
                    title: author + ' on Infinity',
                    text: 'View this post on Infinity',
                    url: url
                });
                showFeedback('Shared post link');
                return;
            } catch (shareErr) {
                if (shareErr && shareErr.name === 'AbortError') return;
            }
        }

        try {
            await copyToClipboard(url);
            showFeedback('Post link copied: ' + url.replace(/^https?:\/\//, ''));
        } catch (_) {
            window.prompt('Copy Post Link:', url);
        }
    } catch (err) {
        console.error('copyActivePostShareLink error:', err);
    }
};

// Open a post directly in the native Comments page overlay by UUID
window.openPostCommentsById = async function (postId) {
    var cleanId = String(postId || '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanId)) return;

    var card = document.querySelector('.social-post-card[data-post-id="' + cleanId + '"]');
    if (!card) {
        try {
            var res = await fetch('/api/posts/' + encodeURIComponent(cleanId), { credentials: 'include', cache: 'no-store' });
            if (res.ok) {
                var json = await res.json();
                if (json && json.success && json.data && typeof window.buildDbPostCard === 'function') {
                    card = window.buildDbPostCard(json.data);
                }
            }
        } catch (err) {
            console.error('openPostCommentsById fetch error:', err);
        }
    }
    if (card && typeof openPostComments === 'function') {
        await openPostComments(card, null, { publicView: true });
    }
};

// Bidirectional URL sync:
// - Opening a post's Comments page updates URL to /<username>/<post_id>
// - Opening ANY profile (from home, search, networks, comments, anywhere) updates URL to /<username>
// - Leaving/closing back to home resets URL to /
(function () {
    var UUID_PATH_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    var RESERVED_SLUGS = {
        login: 1,
        admin: 1,
        api: 1,
        auth: 1,
        company: 1,
        'company-networks': 1,
        'company-seeds': 1,
        'build-network': 1,
        'favicon.ico': 1,
        'robots.txt': 1,
        'sitemap.xml': 1
    };

    var PLACEHOLDER_HANDLES = {
        username: 1,
        student: 1,
        worker: 1,
        user: 1,
        loading: 1
    };

    function cleanSlug(raw) {
        var clean = String(raw || '')
            .trim()
            .replace(/^(?:♾️|♾|∞|@|\s)+/gu, '')
            .replace(/\s+/g, '');
        if (!clean || clean.length > 64) return '';
        var lower = clean.toLowerCase();
        if (PLACEHOLDER_HANDLES[lower] || RESERVED_SLUGS[lower]) return '';
        return clean;
    }

    function isReservedRoute(pathname) {
        if (!pathname) return false;
        var lower = pathname.toLowerCase();
        return (
            lower.startsWith('/login') ||
            lower.startsWith('/admin') ||
            lower.startsWith('/api/') ||
            lower.startsWith('/auth/') ||
            lower.startsWith('/company') ||
            lower.startsWith('/build-network')
        );
    }

    function isDynamicSlugOrPostPath(pathname) {
        if (!pathname || pathname === '/') return false;
        if (isReservedRoute(pathname)) return false;
        return /^\/[^/]+\/?$/.test(pathname) || /^\/[^/]+\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/?$/i.test(pathname);
    }

    function isElementVisible(el) {
        if (!el) return false;
        try {
            if (el.style && el.style.display === 'none') return false;
            var cs = window.getComputedStyle(el);
            return cs.display !== 'none' && cs.visibility !== 'hidden';
        } catch (_) {
            return false;
        }
    }

    function getActiveCommentPostId() {
        var ov = document.getElementById('postCommentsOverlay');
        if (!isElementVisible(ov)) return '';
        var id = String((ov && ov.dataset && ov.dataset.activePostId) || window.__activeCommentPostId || '').trim();
        return UUID_PATH_RE.test(id) ? id : '';
    }

    function getActiveOverlayHandle() {
        var ap = document.getElementById('authorProfileOverlay');
        if (isElementVisible(ap)) {
            var apEl = document.getElementById('apAuthorHandle') || document.getElementById('apInfoHandle');
            return cleanSlug(apEl ? apEl.textContent : '');
        }
        var sp = document.getElementById('studentProfilePage');
        if (isElementVisible(sp)) {
            var spEl = document.getElementById('spHandle');
            return cleanSlug(spEl ? spEl.textContent : '');
        }
        var wp = document.getElementById('workerProfileOverlay');
        if (isElementVisible(wp)) {
            try {
                var frame = document.getElementById('workerProfileFrame');
                var fdoc = frame && (frame.contentDocument || (frame.contentWindow && frame.contentWindow.document));
                if (fdoc) {
                    var wh = fdoc.getElementById('workerInfoHandle') || fdoc.getElementById('workerFeedHandle');
                    var wClean = cleanSlug(wh ? wh.textContent : '');
                    if (wClean && wClean !== 'worker') return wClean;
                }
            } catch (_) {}
            var ownW = (typeof window.getSignedInOwnProfile === 'function') ? window.getSignedInOwnProfile() : {};
            return cleanSlug(window.__lastReadonlyWorkerUsername || ownW.username || '');
        }
        var up = document.getElementById('userProfilePage');
        if (isElementVisible(up)) {
            var upEl = document.getElementById('display-prof-username') || up.querySelector('.profile-handle');
            var upClean = cleanSlug(upEl ? upEl.textContent : '');
            if (upClean && upClean !== 'username') return upClean;
            var ownU = (typeof window.getSignedInOwnProfile === 'function') ? window.getSignedInOwnProfile() : {};
            return cleanSlug(ownU.username || '');
        }
        var vp = document.getElementById('visitorFeedPage');
        if (isElementVisible(vp)) {
            var vpEl = vp.querySelector('.profile-handle');
            var vpClean = cleanSlug(vpEl ? vpEl.textContent : '');
            if (vpClean && vpClean !== 'username') return vpClean;
            var ownV = (typeof window.getSignedInOwnProfile === 'function') ? window.getSignedInOwnProfile() : {};
            return cleanSlug(ownV.username || '');
        }
        return null;
    }

    function isAnyProfileOverlayOpen() {
        return (
            isElementVisible(document.getElementById('authorProfileOverlay')) ||
            isElementVisible(document.getElementById('workerProfileOverlay')) ||
            isElementVisible(document.getElementById('studentProfilePage')) ||
            isElementVisible(document.getElementById('userProfilePage')) ||
            isElementVisible(document.getElementById('visitorFeedPage'))
        );
    }

    window.setInfinityPostUrl = function (postId, postCard) {
        try {
            var path = window.location.pathname || '/';
            if (isReservedRoute(path)) return;
            var nextPath = window.buildInfinityPostUrlPath(postId, postCard);
            if (!nextPath) return;
            if (window.location.pathname !== nextPath) {
                window.history.replaceState(null, '', nextPath);
            }
        } catch (_) {}
    };

    window.setInfinityProfileUrl = function (rawUsername) {
        try {
            var path = window.location.pathname || '/';
            if (isReservedRoute(path)) return;
            var clean = cleanSlug(rawUsername);
            if (!clean) return;
            var nextPath = '/' + encodeURIComponent(clean);
            if (window.location.pathname !== nextPath) {
                window.history.replaceState(null, '', nextPath);
            }
        } catch (_) {}
    };

    window.resetInfinityUrlToHome = function (force) {
        try {
            var path = window.location.pathname || '/';
            if (!isDynamicSlugOrPostPath(path)) return;
            if (!force && (window.__INFINITY_INITIAL_PROFILE_OPENING__ || window.__INFINITY_INITIAL_POST_OPENING__)) return;
            if (!force && (getActiveCommentPostId() || isAnyProfileOverlayOpen())) return;
            window.history.replaceState(null, '', '/');
        } catch (_) {}
    };

    if (window.__infinityUrlSyncTimer) {
        try { clearInterval(window.__infinityUrlSyncTimer); } catch (_) {}
    }
    window.__infinityUrlSyncTimer = setInterval(function () {
        try {
            var path = window.location.pathname || '/';
            if (isReservedRoute(path)) return;
            if (window.__INFINITY_INITIAL_PROFILE_OPENING__ || window.__INFINITY_INITIAL_POST_OPENING__) return;

            // Priority 1: Comments page open -> /<username>/<post_id>
            var activePostId = getActiveCommentPostId();
            if (activePostId) {
                var postTarget = window.buildInfinityPostUrlPath(activePostId, activeCommentPost);
                if (postTarget && path !== postTarget) {
                    window.history.replaceState(null, '', postTarget);
                }
                return;
            }

            // Priority 2: Profile overlay open -> /<username>
            if (isAnyProfileOverlayOpen()) {
                var activeHandle = getActiveOverlayHandle();
                if (activeHandle) {
                    var targetPath = '/' + encodeURIComponent(activeHandle);
                    if (path !== targetPath) {
                        window.history.replaceState(null, '', targetPath);
                    }
                }
                return;
            }

            // Priority 3: Neither open -> reset back to /
            if (isDynamicSlugOrPostPath(path)) {
                window.history.replaceState(null, '', '/');
            }
        } catch (_) {}
    }, 100);

    if (!window.__infinityUrlSyncListenersBound) {
        window.__infinityUrlSyncListenersBound = true;
        window.addEventListener('popstate', function () {
            window.setTimeout(function () {
                if (typeof window.resetInfinityUrlToHome === 'function') {
                    window.resetInfinityUrlToHome(false);
                }
            }, 0);
        });
        document.addEventListener('click', function (ev) {
            var target = ev && ev.target;
            if (!target || !target.closest) return;
            if (target.closest('.fixed-footer .footer-item, .back-btn, .profile-back-btn, .sp-back-btn, .ap-back-btn, #mainHeader .logo')) {
                window.setTimeout(function () {
                    if (typeof window.resetInfinityUrlToHome === 'function') {
                        window.resetInfinityUrlToHome(false);
                    }
                }, 0);
            }
        }, true);
    }
})();


/* =====================================================================
 * UNIFIED ACCOUNT REQUESTS SYSTEM (Business / Student / Work / User / Gov)
 *   - Any user submits a request under "Send Requests" -> Admin > Received Requests
 *   - Admin allots/forwards from "Send Requests" -> Target account > Received Requests
 *   - Completed / Declined / Cancelled -> "Past Requests"
 * ===================================================================== */
(function () {
    let arActiveAccountType = 'personal';
    let arActiveAccountId = '';
    let arActiveTab = 'received';

    function arGetActiveAccount() {
        const own = (typeof window.getSignedInOwnProfile === 'function')
            ? (window.getSignedInOwnProfile() || {})
            : {};
        const id = String(own.id || arActiveAccountId || '').trim();
        const type = String(arActiveAccountType || own.account_type || 'personal').trim().toLowerCase() || 'personal';
        return { id, account_type: type };
    }

    function arResetOverlayUI() {
        const cr = document.getElementById('acctReqCountReceived');
        const cs = document.getElementById('acctReqCountSent');
        const cp = document.getElementById('acctReqCountPast');
        if (cr) cr.textContent = '0';
        if (cs) cs.textContent = '0';
        if (cp) cp.textContent = '0';
        const listEl = document.getElementById('acctReqListContainer');
        if (listEl) listEl.innerHTML = '';
        const msgEl = document.getElementById('acctReqStatusMsg');
        if (msgEl) { msgEl.style.display = 'none'; msgEl.textContent = ''; }
    }

    function arEscape(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function arFormatDate(iso) {
        if (!iso) return '';
        try {
            return new Date(iso).toLocaleString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
            });
        } catch {
            return String(iso);
        }
    }

    function arLabelForType(type) {
        const t = String(type || 'personal').toLowerCase();
        if (t === 'business') return 'BUSINESS REQUESTS';
        if (t === 'student') return 'STUDENT REQUESTS';
        if (t === 'creator' || t === 'work') return 'WORK REQUESTS';
        if (t === 'government') return 'GOVERNMENT REQUESTS';
        if (t === 'company') return 'COMPANY REQUESTS';
        return 'USER REQUESTS';
    }

    function arStatusMeta(status) {
        const s = String(status || '').toLowerCase();
        if (s === 'pending_admin') return { label: 'Pending Admin', bg: 'rgba(245,158,11,0.18)', fg: '#fbbf24' };
        if (s === 'allotted') return { label: 'Active / Allotted', bg: 'rgba(59,130,246,0.18)', fg: '#60a5fa' };
        if (s === 'completed') return { label: 'Completed', bg: 'rgba(16,185,129,0.18)', fg: '#34d399' };
        if (s === 'declined') return { label: 'Declined', bg: 'rgba(239,68,68,0.18)', fg: '#f87171' };
        if (s === 'cancelled') return { label: 'Cancelled', bg: 'rgba(148,163,184,0.18)', fg: '#cbd5e1' };
        return { label: s || 'Pending', bg: 'rgba(148,163,184,0.18)', fg: '#cbd5e1' };
    }

    function arPaintTabs() {
        const map = {
            received: document.getElementById('acctReqTabReceived'),
            sent: document.getElementById('acctReqTabSent'),
            past: document.getElementById('acctReqTabPast'),
        };
        Object.keys(map).forEach(k => {
            const btn = map[k];
            if (!btn) return;
            const active = (k === arActiveTab);
            btn.style.borderColor = active ? 'rgba(0,240,255,0.55)' : 'rgba(255,255,255,0.12)';
            btn.style.background = active ? '#172233' : '#0f1622';
            btn.style.color = active ? '#ffffff' : '#94a3b8';
        });
        const sendFab = document.getElementById('acctReqFloatingSendBtn');
        if (sendFab) sendFab.style.display = arActiveTab === 'sent' ? 'inline-flex' : 'none';
    }

    window.openMyAccountRequests = function (fallbackType) {
        const own = (typeof window.getSignedInOwnProfile === 'function')
            ? (window.getSignedInOwnProfile() || {})
            : {};
        const profileType =
            own.account_type ||
            (window.currentAuthProfile && window.currentAuthProfile.account_type) ||
            (typeof currentAuthUser !== 'undefined' && currentAuthUser && currentAuthUser.account_type) ||
            fallbackType ||
            'personal';
        const normType = String(profileType || 'personal').trim().toLowerCase();
        window.openAccountRequestsPage(normType, arLabelForType(normType));
    };

    window.openAccountRequestsPage = function (accountType, title) {
        const own = (typeof window.getSignedInOwnProfile === 'function')
            ? (window.getSignedInOwnProfile() || {})
            : {};
        arActiveAccountId = String(own.id || '').trim();
        arActiveAccountType = String(accountType || own.account_type || 'personal').trim().toLowerCase() || 'personal';
        arActiveTab = 'received';
        const overlay = document.getElementById('accountRequestsOverlay');
        const titleEl = document.getElementById('acctReqOverlayTitle');
        if (titleEl) titleEl.textContent = String(title || arLabelForType(arActiveAccountType)).toUpperCase();
        arResetOverlayUI();
        arSyncFooter();
        if (overlay) overlay.style.display = 'flex';
        arPaintTabs();
        void window.loadAccountRequests();
    };

    function arSyncFooter() {
        const isBusiness = String(arActiveAccountType || '').toLowerCase() === 'business';
        const stdFooter = document.getElementById('acctReqStandardFooter');
        const bizFooter = document.getElementById('acctReqBusinessFooter');
        if (stdFooter) stdFooter.style.display = isBusiness ? 'none' : 'flex';
        if (bizFooter) bizFooter.style.display = isBusiness ? 'flex' : 'none';
    }

    window.navigateFromAccountRequestsBusinessFooter = function (action) {
        if (typeof window.closeAccountRequestsPage === 'function') {
            window.closeAccountRequestsPage();
        }
        if (action === 'home') {
            if (typeof switchBusinessTab === 'function') {
                switchBusinessTab('home', document.getElementById('btn-business-home'));
            }
        } else if (action === 'staff') {
            if (typeof switchBusinessTab === 'function') {
                switchBusinessTab('staff', document.getElementById('btn-business-staff'));
            }
        } else if (action === 'products') {
            if (typeof openAllInfoHub === 'function') {
                openAllInfoHub({ initialTab: 'info-view-all' });
            }
        } else if (action === 'services') {
            if (typeof openAllInfoHub === 'function') {
                openAllInfoHub({ initialTab: 'info-view-services' });
            }
        } else if (action === 'vacancies') {
            if (typeof openAllInfoHub === 'function') {
                openAllInfoHub({ initialTab: 'info-view-vacancies' });
            }
        }
    };

    window.closeAccountRequestsPage = function () {
        const sendOverlay = document.getElementById('sendRequestPageOverlay');
        if (sendOverlay) sendOverlay.style.display = 'none';
        const overlay = document.getElementById('accountRequestsOverlay');
        if (overlay) overlay.style.display = 'none';
    };

    window.openSendRequestPage = function () {
        const sendOverlay = document.getElementById('sendRequestPageOverlay');
        if (sendOverlay) sendOverlay.style.display = 'flex';
        const errEl = document.getElementById('srFormErrorMsg');
        if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
        window.selectSendRequestType(document.getElementById('acctReqTypeInput')?.value || 'product');
    };

    window.closeSendRequestPage = function () {
        const sendOverlay = document.getElementById('sendRequestPageOverlay');
        if (sendOverlay) sendOverlay.style.display = 'none';
    };

    window.selectSendRequestType = function (type) {
        const norm = String(type || 'product').toLowerCase() === 'service' ? 'service' : 'product';
        const input = document.getElementById('acctReqTypeInput');
        if (input) input.value = norm;
        const pBtn = document.getElementById('srTypeProductBtn');
        const sBtn = document.getElementById('srTypeServiceBtn');
        if (pBtn) {
            pBtn.style.borderColor = norm === 'product' ? '#00f0ff' : 'rgba(255,255,255,0.14)';
            pBtn.style.background = norm === 'product' ? 'rgba(0,240,255,0.12)' : '#0f1622';
        }
        if (sBtn) {
            sBtn.style.borderColor = norm === 'service' ? '#00f0ff' : 'rgba(255,255,255,0.14)';
            sBtn.style.background = norm === 'service' ? 'rgba(0,240,255,0.12)' : '#0f1622';
        }
    };

    window.switchAccountRequestsTab = function (tab) {
        arActiveTab = (tab === 'sent' || tab === 'past') ? tab : 'received';
        arPaintTabs();
        void window.loadAccountRequests();
    };

    window.loadAccountRequests = async function () {
        const listEl = document.getElementById('acctReqListContainer');
        if (!listEl) return;
        listEl.innerHTML = '<div style="padding:24px;text-align:center;color:#94a3b8;font-size:0.86rem;">Loading requests…</div>';
        try {
            const active = arGetActiveAccount();
            arActiveAccountId = active.id;
            const query = 'box=' + encodeURIComponent(arActiveTab) +
                '&account_type=' + encodeURIComponent(active.account_type) +
                (active.id ? '&account_id=' + encodeURIComponent(active.id) : '');
            const res = await fetch('/api/requests?' + query, {
                credentials: 'include',
                cache: 'no-store',
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) {
                listEl.innerHTML = '<div style="padding:24px;text-align:center;color:#f87171;font-size:0.86rem;border:1px dashed rgba(248,113,113,0.35);border-radius:10px;">' +
                    arEscape(json?.error?.message || 'Please sign in to view your requests.') + '</div>';
                return;
            }
            const counts = json.counts || { received: 0, sent: 0, past: 0 };
            const cr = document.getElementById('acctReqCountReceived');
            const cs = document.getElementById('acctReqCountSent');
            const cp = document.getElementById('acctReqCountPast');
            if (cr) cr.textContent = String(counts.received ?? 0);
            if (cs) cs.textContent = String(counts.sent ?? 0);
            if (cp) cp.textContent = String(counts.past ?? 0);

            const rows = Array.isArray(json.data) ? json.data : [];
            if (rows.length === 0) {
                const emptyTitle = arActiveTab === 'received'
                    ? 'No Received Requests'
                    : arActiveTab === 'sent'
                    ? 'No Active Sent Requests'
                    : 'No Past Requests';
                const emptySub = arActiveTab === 'received'
                    ? 'Requests allotted to your account by Admin will appear here.'
                    : arActiveTab === 'sent'
                    ? 'Tap Send Requests below to submit a new request to Admin.'
                    : 'Completed, declined, or cancelled requests appear here.';
                listEl.innerHTML =
                    '<div style="padding:36px 16px;text-align:center;border:1px dashed rgba(255,255,255,0.16);border-radius:12px;background:#0e141f;">' +
                        '<div style="font-size:1.8rem;margin-bottom:8px;">🔍</div>' +
                        '<div style="font-weight:800;font-size:0.96rem;color:#fff;margin-bottom:4px;">' + emptyTitle + '</div>' +
                        '<div style="font-size:0.82rem;color:#94a3b8;">' + emptySub + '</div>' +
                    '</div>';
                return;
            }

            listEl.innerHTML = rows.map(r => {
                const st = arStatusMeta(r.status);
                const urgentBadge = r.urgency === 'urgent'
                    ? '<span style="font-size:0.68rem;padding:2px 7px;border-radius:999px;background:rgba(239,68,68,0.22);color:#fca5a5;font-weight:700;">URGENT</span>'
                    : '';
                const metaLine = arActiveTab === 'received'
                    ? 'From: ' + arEscape(r.sender_display_name || 'Infinity Admin') + (r.sender_username ? ' (@' + arEscape(r.sender_username) + ')' : '')
                    : arActiveTab === 'sent'
                    ? 'Sent to Admin • ' + arEscape(arFormatDate(r.created_at))
                    : arEscape(arFormatDate(r.resolved_at || r.updated_at || r.created_at));
                const adminNoteHtml = r.admin_note
                    ? '<div style="margin-top:8px;padding:7px 9px;border-radius:7px;background:rgba(0,240,255,0.08);border-left:3px solid #00f0ff;font-size:0.8rem;color:#cbd5e1;"><strong>Note:</strong> ' + arEscape(r.admin_note) + '</div>'
                    : '';

                const metaAtts = Array.isArray(r.metadata?.attachments) ? r.metadata.attachments : [];
                let attachmentsHtml = '';
                if (metaAtts.length > 0) {
                    const attItems = metaAtts.map(att => {
                        const attUrl = String(att?.url || '').trim();
                        if (!attUrl) return '';
                        const attName = String(att?.name || 'Attachment').trim();
                        const attType = String(att?.type || '').toLowerCase();
                        const isImg = attType.startsWith('image/') || /\.(jpe?g|png|gif|webp|bmp|svg|avif|heic|heif|ico|jfif|tiff?)(\?|#|$)/i.test(attUrl) || /\.(jpe?g|png|gif|webp|bmp|svg|avif|heic|heif|ico|jfif|tiff?)$/i.test(attName);
                        if (isImg) {
                            return '<a href="' + arEscape(attUrl) + '" target="_blank" rel="noopener noreferrer" style="display:inline-block;border-radius:8px;overflow:hidden;border:1px solid rgba(0,240,255,0.28);background:#0b111d;">' +
                                '<img src="' + arEscape(attUrl) + '" alt="' + arEscape(attName) + '" style="width:72px;height:72px;object-fit:cover;display:block;" />' +
                            '</a>';
                        }
                        return '<a href="' + arEscape(attUrl) + '" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:5px;padding:6px 10px;border-radius:8px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);color:#67e8f9;font-size:0.75rem;text-decoration:none;word-break:break-all;">📎 ' + arEscape(attName) + '</a>';
                    }).filter(Boolean).join('');
                    if (attItems) {
                        attachmentsHtml = '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;">' + attItems + '</div>';
                    }
                }

                let actionsHtml = '';
                if (arActiveTab === 'received' && r.status === 'allotted') {
                    actionsHtml =
                        '<div style="display:flex;gap:8px;margin-top:10px;">' +
                            '<button type="button" onclick="window.updateAccountRequestStatus(\'' + arEscape(r.id) + '\', \'completed\')" style="flex:1;padding:7px 10px;border:none;border-radius:7px;background:#059669;color:#fff;font-size:0.78rem;font-weight:700;cursor:pointer;">✓ Mark Completed</button>' +
                            '<button type="button" onclick="window.updateAccountRequestStatus(\'' + arEscape(r.id) + '\', \'declined\')" style="flex:1;padding:7px 10px;border:none;border-radius:7px;background:#dc2626;color:#fff;font-size:0.78rem;font-weight:700;cursor:pointer;">✕ Decline</button>' +
                        '</div>';
                } else if (arActiveTab === 'sent' && r.status === 'pending_admin') {
                    actionsHtml =
                        '<div style="display:flex;justify-content:flex-end;margin-top:8px;">' +
                            '<button type="button" onclick="window.updateAccountRequestStatus(\'' + arEscape(r.id) + '\', \'cancelled\')" style="padding:5px 10px;border:1px solid #475569;border-radius:6px;background:transparent;color:#cbd5e1;font-size:0.75rem;font-weight:700;cursor:pointer;">Cancel Request</button>' +
                        '</div>';
                }

                return (
                    '<div style="background:#111827;border:1px solid rgba(255,255,255,0.12);border-radius:12px;padding:12px;">' +
                        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
                            '<strong style="font-size:0.94rem;color:#00f0ff;">' + arEscape(r.title) + '</strong>' +
                            '<div style="display:flex;gap:5px;align-items:center;">' +
                                urgentBadge +
                                '<span style="font-size:0.68rem;padding:2px 8px;border-radius:999px;background:' + st.bg + ';color:' + st.fg + ';font-weight:700;">' + st.label + '</span>' +
                            '</div>' +
                        '</div>' +
                        '<div style="font-size:0.75rem;color:#94a3b8;margin-top:4px;">' + metaLine + '</div>' +
                        (r.description ? '<p style="margin:8px 0 0;font-size:0.84rem;color:#e2e8f0;white-space:pre-wrap;line-height:1.45;">' + arEscape(r.description).replace(/^(Type|Overview|Quantity|Budget|Specifications|Delivery Location|Message|Attachments):/gm, '<span style="color:#00f0ff;font-weight:700;">$1:</span>') + '</p>' : '') +
                        attachmentsHtml +
                        adminNoteHtml +
                        actionsHtml +
                    '</div>'
                );
            }).join('');
        } catch {
            listEl.innerHTML = '<div style="padding:24px;text-align:center;color:#f87171;font-size:0.86rem;">Network error loading requests.</div>';
        }
    };

    window.submitAccountRequest = async function (event) {
        event.preventDefault();
        const typeEl = document.getElementById('acctReqTypeInput');
        const titleEl = document.getElementById('acctReqTitleInput');
        const overviewEl = document.getElementById('acctReqOverviewInput');
        const qtyEl = document.getElementById('acctReqQtyInput');
        const bMinEl = document.getElementById('acctReqBudgetMinInput');
        const bMaxEl = document.getElementById('acctReqBudgetMaxInput');
        const descEl = document.getElementById('acctReqDescInput');
        const locEl = document.getElementById('acctReqLocationInput');
        const msgInputEl = document.getElementById('acctReqMessageInput');
        const filesEl = document.getElementById('acctReqFilesInput');
        const btn = document.getElementById('acctReqSubmitBtn');
        const errEl = document.getElementById('srFormErrorMsg');
        const statusEl = document.getElementById('acctReqStatusMsg');

        const reqType = String(typeEl?.value || 'product').toLowerCase() === 'service' ? 'service' : 'product';
        const title = (titleEl?.value || '').trim();
        if (!title) return;

        const overview = (overviewEl?.value || '').trim();
        const quantity = (qtyEl?.value || '').trim();
        const budgetMin = (bMinEl?.value || '').trim();
        const budgetMax = (bMaxEl?.value || '').trim();
        const specs = (descEl?.value || '').trim();
        const location = (locEl?.value || '').trim();
        const extraMsg = (msgInputEl?.value || '').trim();
        const rawFiles = filesEl && filesEl.files ? Array.from(filesEl.files) : [];
        const fileNames = rawFiles.map(f => f.name).filter(Boolean);

        if (btn) { btn.disabled = true; btn.textContent = rawFiles.length ? 'UPLOADING 1/' + rawFiles.length + '…' : 'SENDING…'; }
        if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }

        try {
            const active = arGetActiveAccount();
            const uploadedAttachments = [];
            for (let i = 0; i < rawFiles.length; i++) {
                const file = rawFiles[i];
                if (btn) btn.textContent = 'UPLOADING ' + (i + 1) + '/' + rawFiles.length + '…';
                const fd = new FormData();
                fd.append('file', file);
                fd.append('folder', 'requests');
                if (active.id) fd.append('user_id', active.id);
                const upRes = await fetch('/api/worker/upload', {
                    method: 'POST',
                    credentials: 'include',
                    body: fd,
                });
                const upJson = await upRes.json().catch(() => ({}));
                if (!upRes.ok || !upJson?.success || !upJson?.data?.url) {
                    if (errEl) {
                        errEl.style.display = 'block';
                        errEl.textContent = upJson?.error?.message || ('Failed to upload ' + (file.name || 'attachment') + '.');
                    }
                    return;
                }
                uploadedAttachments.push({
                    name: file.name || ('attachment-' + (i + 1)),
                    url: upJson.data.url,
                    type: file.type || '',
                    provider: upJson.data.provider || 'imgbb',
                });
            }

            if (btn) btn.textContent = 'SENDING…';
            const attachmentUrls = uploadedAttachments.map(a => a.url);
            const lines = [];
            lines.push('Type: ' + reqType.toUpperCase());
            if (overview) lines.push('Overview: ' + overview);
            if (quantity) lines.push('Quantity: ' + quantity);
            if (budgetMin || budgetMax) lines.push('Budget: ₹' + (budgetMin || '0') + ' - ₹' + (budgetMax || '0'));
            if (specs) lines.push('Specifications: ' + specs);
            if (location) lines.push('Delivery Location: ' + location);
            if (extraMsg) lines.push('Message: ' + extraMsg);
            if (uploadedAttachments.length) {
                lines.push('Attachments: ' + uploadedAttachments.map(a => a.name + ' (' + a.url + ')').join(', '));
            }
            const description = lines.join('\n');

            const res = await fetch('/api/requests', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    sender_user_id: active.id || undefined,
                    sender_account_type: active.account_type,
                    title,
                    category: reqType,
                    urgency: 'normal',
                    description,
                    metadata: {
                        request_type: reqType,
                        overview,
                        quantity,
                        budget_min: budgetMin,
                        budget_max: budgetMax,
                        specifications: specs,
                        delivery_location: location,
                        additional_message: extraMsg,
                        attachment_names: fileNames,
                        attachment_urls: attachmentUrls,
                        attachments: uploadedAttachments,
                    },
                }),
            });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) {
                if (errEl) {
                    errEl.style.display = 'block';
                    errEl.textContent = json?.error?.message || 'Failed to send request.';
                }
                return;
            }
            if (titleEl) titleEl.value = '';
            if (overviewEl) overviewEl.value = '';
            if (qtyEl) qtyEl.value = '';
            if (bMinEl) bMinEl.value = '';
            if (bMaxEl) bMaxEl.value = '';
            if (descEl) descEl.value = '';
            if (locEl) locEl.value = '';
            if (msgInputEl) msgInputEl.value = '';
            if (filesEl) filesEl.value = '';

            window.closeSendRequestPage();
            arActiveTab = 'sent';
            arPaintTabs();
            if (statusEl) {
                statusEl.style.display = 'block';
                statusEl.style.color = '#34d399';
                statusEl.textContent = 'Request sent to Admin! Track it below.';
            }
            await window.loadAccountRequests();
        } catch {
            if (errEl) {
                errEl.style.display = 'block';
                errEl.textContent = 'Network error sending request.';
            }
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'SEND REQUEST ↗'; }
        }
    };

    window.updateAccountRequestStatus = async function (id, nextStatus) {
        if (!id) return;
        try {
            const res = await fetch('/api/requests/' + encodeURIComponent(id), {
                method: 'PATCH',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    status: nextStatus,
                    account_id: arGetActiveAccount().id || undefined,
                }),
            });
            if (!res.ok) {
                const j = await res.json().catch(() => ({}));
                alert(j?.error?.message || 'Could not update request status.');
                return;
            }
            await window.loadAccountRequests();
        } catch {
            alert('Network error updating request.');
        }
    };
})();
