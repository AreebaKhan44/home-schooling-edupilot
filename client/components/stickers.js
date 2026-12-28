// The built-in stickers: a picture with a few words. The server checks the names (stickers in chat-personal.js).
const stickers = {
  "well-done": ["👏", "Well done!", "green"], "great-work": ["🎉", "Great work", "violet"], star: ["🌟", "You're a star", "gold"], "keep-going": ["💪", "Keep going", "blue"], "good-luck": ["🍀", "Good luck", "green"], trophy: ["🏆", "Champion", "gold"],
  "thank-you": ["🙏", "Thank you", "blue"], welcome: ["🤗", "Welcome", "green"], please: ["🥺", "Please", "violet"], sorry: ["😔", "Sorry", "blue"], hello: ["👋", "Hello", "gold"], "good-morning": ["🌞", "Good morning", "gold"], "good-night": ["🌙", "Good night", "violet"], bye: ["🚌", "Goodbye", "blue"],
  yes: ["👍", "Yes", "green"], no: ["👎", "No", "red"], ok: ["👌", "OK", "green"], question: ["🙋", "I have a question", "violet"], idea: ["💡", "I have an idea", "gold"], thinking: ["🤔", "Let me think", "blue"], done: ["✅", "All done", "green"], waiting: ["⏳", "Please wait", "red"],
  homework: ["📝", "Homework time", "blue"], reading: ["📖", "Reading time", "green"], "class-time": ["🧑‍🏫", "Class time", "violet"], break: ["🧃", "Break time", "gold"], birthday: ["🎂", "Happy birthday", "red"], eid: ["🌙", "Eid Mubarak", "green"], "get-well": ["💐", "Get well soon", "red"], love: ["💙", "Much love", "blue"],
};

export function sticker(name) {
  const [mark, words, tone] = stickers[name] || ["🏷️", "Sticker", "blue"];
  return `<span class="st-sticker st-${tone}"><span aria-hidden="true">${mark}</span><b>${words}</b></span>`;
}

export function stickerPicker(attribute) {
  return `<div class="st-grid">${Object.keys(stickers).map((name) => `<button type="button" ${attribute}="${name}">${sticker(name)}</button>`).join("")}</div>`;
}
