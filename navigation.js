
const menuItems = [
  { id: "home", title: "🏠 হোম" },
  { id: "blood", title: "🩸 রক্তদাতা খুঁজুন" },
  { id: "help", title: "🤝 মানবিক সহায়তা" },
  { id: "organizations", title: "🏢 সংগঠন" },
  { id: "profile", title: "👤 আমার প্রোফাইল" }
];

export function renderNavigation(container, onNavigate) {
  if (!container) {
    throw new Error("Navigation container পাওয়া যায়নি।");
  }

  container.innerHTML = "";

  const nav = document.createElement("nav");
  nav.className = "main-navigation";
  nav.setAttribute("aria-label", "প্রধান মেনু");

  menuItems.forEach(item => {
    const button = document.createElement("button");

    button.type = "button";
    button.textContent = item.title;
    button.className = "nav-button";

    button.addEventListener("click", () => {
      if (typeof onNavigate === "function") {
        onNavigate(item.id);
      }
    });

    nav.appendChild(button);
  });

  container.appendChild(nav);
}

