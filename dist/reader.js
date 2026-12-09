(() => {
  const dialog = document.querySelector("#profile-dialog");
  if (!dialog || typeof dialog.showModal !== "function") return;

  const profileBank = document.querySelector(".profile-bank");
  const dialogBody = dialog.querySelector(".dialog-body");
  const closeButton = dialog.querySelector(".close-profile");
  const peopleCards = [...document.querySelectorAll(".person-card")];
  const bookCards = [...document.querySelectorAll(".library-book")];
  const peopleSearch = document.querySelector("#people-search");
  const bookSearch = document.querySelector("#book-search");
  const personFilters = [...document.querySelectorAll("[data-person-filter]")];
  const bookFilters = [...document.querySelectorAll("[data-book-filter]")];
  const showBooksButton = document.querySelector("#show-books");
  const settings = document.querySelector(".type-control");
  const sizeChoices = [...settings.querySelectorAll('input[name="text-size"]')];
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

  function rememberHash(hash) {
    try { history.replaceState(null, "", hash || location.pathname + location.search); }
    catch (error) {
      if (error.name !== "SecurityError") throw error;
    }
  }

  function openProfile(target, trigger, direct = false) {
    const sheet = target?.closest(".person-sheet");
    if (!sheet) return;
    if (dialog.open) {
      if (sheet !== activeProfile) return;
      showProfileTarget(target);
      if (!direct) rememberHash("#" + target.id);
      return;
    }
    previousHash = direct ? "#people" : location.hash;
    opener = trigger;
    activeProfile = sheet;
    profilePlaceholder = document.createComment("profile location");
    sheet.before(profilePlaceholder);
    dialogBody.append(sheet);
    dialog.setAttribute("aria-labelledby", sheet.querySelector("h2").id);
    dialog.showModal();
    dialog.scrollTop = 0;
    showProfileTarget(target);
    if (!direct) rememberHash("#" + target.id);
  }

  function showProfileTarget(target) {
    if (target.matches(".concept, .lesson")) {
      target.open = true;
      target.scrollIntoView({ block: "start" });
      target.querySelector("summary").focus({ preventScroll: true });
    } else if (target.matches(".profile-book")) {
      target.scrollIntoView({ block: "start" });
      target.focus({ preventScroll: true });
    } else {
      target.querySelector("h2").focus({ preventScroll: true });
    }
  }

  document.addEventListener("click", event => {
    if (settings.open && !settings.contains(event.target)) settings.open = false;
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
    if (!activeProfile) return;
    profilePlaceholder.replaceWith(activeProfile);
    activeProfile = null;
    profilePlaceholder = null;
    rememberHash(previousHash);
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    else document.querySelector("#people-title").focus({ preventScroll: true });
    opener = null;
  });

  settings.addEventListener("keydown", event => {
    if (event.key === "Escape" && settings.open) {
      settings.open = false;
      settings.querySelector("summary").focus();
    }
  });
  function setSize(value) {
    const choice = sizeChoices.find(input => input.value === value) || sizeChoices[0];
    document.documentElement.dataset.size = choice.value;
    choice.checked = true;
  }
  try { setSize(localStorage.getItem("thought-reader-text-size")); }
  catch { setSize("normal"); }
  settings.addEventListener("change", event => {
    setSize(event.target.value);
    try { localStorage.setItem("thought-reader-text-size", event.target.value); } catch {}
  });

  function showCurrentSection() {
    let current = -1;
    sections.forEach((section, index) => {
      if (section.getBoundingClientRect().top < window.innerHeight * .35) current = index;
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
    } else if (target?.matches("details.topic-card, details.route-card")) {
      target.open = true;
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
