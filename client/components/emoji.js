// The emoji picker used for reactions and in the message box.
const groups = [
  ["😀", "Faces", "😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😋 😛 😜 🤪 🤓 😎 🥳 🤩 🤗 🤔 🤨 😐 😑 😶 🙄 😏 😬 😴 😪 😷 🤒 🤕 🤧 🥵 🥶 😵 🤯 😟 🙁 😮 😲 😳 🥺 😢 😭 😱 😞 😓 😩 😤 😡 🤠"],
  ["👍", "Hands and people", "👍 👎 👌 ✌️ 🤞 🤙 👈 👉 👆 👇 ☝️ ✋ 🖐️ 👋 👏 🙌 👐 🤲 🤝 🙏 ✍️ 💪 👀 🧠 👶 🧒 👦 👧 🧑 👨 👩 👴 👵 🧑‍🏫 👨‍🏫 👩‍🏫 🧑‍🎓 👨‍🎓 👩‍🎓 👨‍👩‍👧 👨‍👩‍👧‍👦"],
  ["❤️", "Hearts and signs", "❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 💯 ✅ ☑️ ✔️ ❌ ❓ ❗ ⚠️ ⭐ 🌟 ✨ 🎉 🎊 🔥 💡 🔔 🔕 📌 📍 ➕ ➖ ➡️ ⬅️ ⬆️ ⬇️ 🔁 🆗 🆕"],
  ["📚", "School", "📚 📖 📕 📗 📘 📙 📓 📔 📒 📝 ✏️ ✒️ 🖊️ 🖍️ 📐 📏 📎 ✂️ 📅 📆 🗓️ ⏰ ⏳ 🎓 🏫 🎒 🧮 🔬 🔭 🧪 🧬 🌍 🗺️ 💻 📱 🖥️ 🖨️ 🎨 🎵 🎼 🎹 🥁 🎭 📊 📈 🏆 🥇 🥈 🥉 🏅"],
  ["⚽", "Play and food", "⚽ 🏏 🏀 🏈 🎾 🏐 🏓 🏸 🥊 🚴 🏊 ♟️ 🎲 🎮 🧩 🪁 🍎 🍌 🍇 🍉 🍓 🥭 🍊 🍕 🍔 🍟 🍪 🍰 🎂 🍫 🍦 🥤 ☕ 🍵 💧"],
  ["🌳", "Nature and travel", "🌳 🌴 🌱 🌷 🌹 🌻 🌞 🌙 ☀️ ⛅ 🌧️ ⛈️ ❄️ 🌈 🐶 🐱 🐰 🐼 🦁 🐯 🐘 🐫 🐦 🦋 🐝 🐢 🐟 🚌 🚗 🚲 ✈️ 🚀 🚆 🏠 🕌 🏞️ 🏖️"],
];

export function emojiPicker(attribute) {
  return `<div class="ej-picker"><div class="ej-tabs" role="tablist" aria-label="Kinds of emoji">${groups.map(([mark, name], index) => `<button type="button" role="tab" data-ej-tab="${index}" aria-selected="${index === 0}" class="${index === 0 ? "is-active" : ""}" aria-label="${name}" title="${name}">${mark}</button>`).join("")}</div>
    <div class="ej-grid">${emojiButtons(0, attribute)}</div></div>`;
}

const emojiButtons = (index, attribute) => groups[index][2].split(" ").map((emoji) => `<button type="button" ${attribute}="${emoji}" aria-label="${emoji}">${emoji}</button>`).join("");

document.addEventListener("click", (event) => {
  const tab = event.target.closest?.("[data-ej-tab]");
  if (!tab) return;
  const picker = tab.closest(".ej-picker");
  const grid = picker.querySelector(".ej-grid");
  // The buttons say what they are for; the new ones say the same.
  const attribute = grid.firstElementChild.getAttributeNames().find((name) => name.startsWith("data-"));
  picker.querySelectorAll("[data-ej-tab]").forEach((item) => {
    item.classList.toggle("is-active", item === tab);
    item.setAttribute("aria-selected", String(item === tab));
  });
  grid.innerHTML = emojiButtons(Number(tab.dataset.ejTab), attribute);
  grid.scrollTop = 0;
});
