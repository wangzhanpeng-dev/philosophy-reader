(() => {
  const dialog = document.querySelector("#profile-dialog");
  if (!dialog || typeof dialog.showModal !== "function") return;

  const dialogBody = dialog.querySelector(".dialog-body");
  const closeButton = dialog.querySelector(".close-profile");
  const peopleCards = [...document.querySelectorAll(".person-card")];
  const bookCards = [...document.querySelectorAll(".library-book")];
  const peopleSearch = document.querySelector("#people-search");
  const bookSearch = document.querySelector("#book-search");
  const personFilters = [...document.querySelectorAll("[data-person-filter]")];
  const bookFilters = [...document.querySelectorAll("[data-book-filter]")];
  const showBooksButton = document.querySelector("#show-books");
  const settings = [...document.querySelectorAll(".type-control")];
  const sizeChoices = [...document.querySelectorAll(".type-options input")];
  const dialogContext = dialog.querySelector(".dialog-context");
  const masthead = document.querySelector(".masthead");
  const navigation = [...document.querySelectorAll(".main-nav a")];
  const sections = navigation.map(link => document.querySelector(link.hash));

  let activePersonFilter = "全部";
  let activeBookFilter = "全部";
  let showingAllBooks = false;
  let activeProfile = null;
  let profilePlaceholder = null;
  let opener = null;
  let previousHash = "";

  function matches(text, query) {
    return query.trim().toLowerCase().split(/\s+/).filter(Boolean).every(word => text.includes(word));
  }

  function filterPeople() {
    let count = 0;
    for (const card of peopleCards) {
      const inCategory = activePersonFilter === "全部" ||
        card.dataset.era === activePersonFilter ||
        card.dataset.tradition.includes(activePersonFilter);
      const visible = inCategory && matches(card.dataset.search, peopleSearch.value);
      card.hidden = !visible;
      if (visible) count += 1;
    }
    document.querySelector("#people-count").textContent = `显示 ${count} 位思想家`;
    document.querySelector("#people-empty").hidden = count !== 0;
  }

  function filterBooks() {
    const matching = bookCards.filter(card =>
      (activeBookFilter === "全部" || card.dataset.level === activeBookFilter) &&
      matches(card.dataset.search, bookSearch.value)
    );
    const visible = showingAllBooks ? matching : matching.slice(0, 9);
    const visibleSet = new Set(visible);
    for (const card of bookCards) card.hidden = !visibleSet.has(card);
    document.querySelector("#book-count").textContent = matching.length > visible.length
      ? `显示 ${visible.length} 本，共找到 ${matching.length} 本`
      : `显示 ${matching.length} 本书`;
    document.querySelector("#book-empty").hidden = matching.length !== 0;
    showBooksButton.hidden = matching.length <= 9;
    showBooksButton.textContent = showingAllBooks ? "收起部分书籍" : `显示全部 ${matching.length} 本`;
  }

  function setPressed(buttons, chosen) {
    for (const button of buttons) button.setAttribute("aria-pressed", String(button === chosen));
  }

  peopleSearch.addEventListener("input", filterPeople);
  for (const button of personFilters) {
    button.addEventListener("click", () => {
      activePersonFilter = button.dataset.personFilter;
      setPressed(personFilters, button);
      filterPeople();
    });
  }
  bookSearch.addEventListener("input", () => {
    showingAllBooks = false;
    filterBooks();
  });
  for (const button of bookFilters) {
    button.addEventListener("click", () => {
      activeBookFilter = button.dataset.bookFilter;
      showingAllBooks = false;
      setPressed(bookFilters, button);
      filterBooks();
    });
  }
  showBooksButton.addEventListener("click", () => {
    const wasShowingAll = showingAllBooks;
    showingAllBooks = !showingAllBooks;
    filterBooks();
    if (wasShowingAll) document.querySelector("#library-title").scrollIntoView({ block: "start" });
  });

  function setReaderUrl(method, hash, state) {
    try { history[method](state, "", hash || location.pathname + location.search); }
    catch (error) {
      if (error.name !== "SecurityError") throw error;
    }
  }

  function parentSection(target) {
    if (target.closest(".lesson") || target.id.startsWith("lessons-title-")) return "#reading";
    if (target.closest(".profile-book") || target.id.startsWith("books-title-")) return "#library";
    return "#people";
  }

  function openProfile(target, trigger, direct = false) {
    const sheet = target?.closest(".person-sheet");
    if (!sheet) return;
    const opening = !dialog.open;
    if (opening) {
      previousHash = direct ? (history.state?.readerOrigin ?? parentSection(target)) : location.hash;
      opener = trigger || (document.activeElement?.matches("a[data-open-profile]") ? document.activeElement : null);
    }
    if (sheet !== activeProfile) {
      if (activeProfile) profilePlaceholder.replaceWith(activeProfile);
      activeProfile = sheet;
      profilePlaceholder = document.createComment("profile location");
      sheet.before(profilePlaceholder);
      dialogBody.append(sheet);
      const title = sheet.querySelector("h2");
      dialog.setAttribute("aria-labelledby", title.id);
      dialogContext.textContent = title.textContent + " · 人物导读";
    }
    if (opening) dialog.showModal();
    showProfileTarget(target);
    if (!direct) {
      const state = opening ? { ...history.state, readerOrigin: previousHash } : history.state;
      setReaderUrl(opening ? "pushState" : "replaceState", "#" + target.id, state);
    }
  }

  function showProfileTarget(target) {
    if (target.matches(".person-sheet, .profile-heading h2")) {
      dialog.scrollTop = 0;
      activeProfile.querySelector("h2").focus({ preventScroll: true });
      return;
    }
    if (target.matches("details")) target.open = true;
    const focusTarget = target.matches("details") ? target.querySelector("summary") : target;
    if (!focusTarget.matches("summary, [tabindex]")) focusTarget.tabIndex = -1;
    target.scrollIntoView({ block: "start" });
    focusTarget.focus({ preventScroll: true });
  }

  document.addEventListener("click", event => {
    for (const panel of settings) {
      if (panel.open && !panel.contains(event.target)) panel.open = false;
    }
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const profileLink = event.target.closest("a[data-open-profile]");
    if (profileLink) {
      const target = document.getElementById(profileLink.hash.slice(1));
      if (!target) return;
      event.preventDefault();
      openProfile(target, profileLink);
      return;
    }
    const topicLink = event.target.closest("a[data-open-topic]");
    if (topicLink) {
      const target = document.getElementById(topicLink.hash.slice(1));
      if (target?.matches("details")) target.open = true;
    }
  });

  closeButton.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
  dialog.addEventListener("close", () => {
    if (!activeProfile || dialog.open) return;
    const closingFromReader = activeProfile.contains(document.getElementById(location.hash.slice(1)));
    profilePlaceholder.replaceWith(activeProfile);
    activeProfile = null;
    profilePlaceholder = null;
    for (const panel of settings) panel.open = false;
    if (closingFromReader) {
      if (history.state?.readerOrigin !== undefined) history.back();
      else setReaderUrl("replaceState", previousHash, history.state);
    }
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    else {
      const section = document.getElementById(previousHash.slice(1));
      const heading = section?.querySelector("h1, h2") || document.querySelector("#welcome-title");
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
      if (closingFromReader) heading.scrollIntoView({ block: "start" });
    }
    opener = null;
  });

  function setSize(value) {
    const size = sizeChoices.some(input => input.value === value) ? value : "normal";
    document.documentElement.dataset.size = size;
    for (const input of sizeChoices) input.checked = input.value === size;
  }
  try { setSize(localStorage.getItem("thought-reader-text-size")); }
  catch { setSize("normal"); }
  for (const panel of settings) {
    panel.addEventListener("change", event => {
      setSize(event.target.value);
      try { localStorage.setItem("thought-reader-text-size", event.target.value); } catch {}
    });
    panel.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !panel.open) return;
      event.preventDefault();
      event.stopPropagation();
      panel.open = false;
      panel.querySelector("summary").focus();
    });
    panel.addEventListener("focusout", event => {
      if (event.relatedTarget && !panel.contains(event.relatedTarget)) panel.open = false;
    });
  }

  function showCurrentSection() {
    let current = -1;
    const threshold = Math.max(masthead.getBoundingClientRect().height + 24, window.innerHeight * .32);
    sections.forEach((section, index) => {
      if (section.getBoundingClientRect().top < threshold) current = index;
    });
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4) current = sections.length - 1;
    navigation.forEach((link, index) => {
      if (index === current) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }
  let scrollQueued = false;
  function queueSectionUpdate() {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(() => { showCurrentSection(); scrollQueued = false; });
  }

  function openDeepLink() {
    const target = document.getElementById(location.hash.slice(1));
    if (target?.closest(".person-sheet")) {
      openProfile(target, null, true);
    } else {
      if (dialog.open) dialog.close();
      if (target?.matches("details.topic-card, details.route-card")) target.open = true;
    }
  }

  document.querySelector("#people-title").tabIndex = -1;
  document.documentElement.classList.add("enhanced");
  filterPeople();
  filterBooks();
  openDeepLink();
  showCurrentSection();
  window.addEventListener("scroll", queueSectionUpdate, { passive: true });
  window.addEventListener("resize", queueSectionUpdate);
  window.addEventListener("hashchange", openDeepLink);
})();
