// Translate only supported surfaces. Keep user-entered places and names intact.
export const words = {
  en: ["Where to?", "Find a ride with your community.", "From", "To", "Find rides", "Search", "Offer a ride", "Request a ride", "Available rides", "Ride requests", "No matches yet", "Send code", "Verify code", "Use my location", "Type a pickup"],
  ta: ["எங்கே செல்ல வேண்டும்?", "உங்கள் குழுவுடன் பயணம் செய்யுங்கள்.", "புறப்படும் இடம்", "சேரும் இடம்", "தேடு", "தேடு", "பயணம் வழங்கு", "பயணம் கோரு", "பயணங்கள்", "கோரிக்கைகள்", "பயணம் கிடைக்கவில்லை", "குறியீடு அனுப்பு", "சரிபார்", "என் இடத்தைப் பயன்படுத்து", "ஏறும் இடத்தை உள்ளிடு"],
  kn: ["ಎಲ್ಲಿಗೆ ಹೋಗಬೇಕು?", "ನಿಮ್ಮ ಸಮುದಾಯದೊಂದಿಗೆ ಪ್ರಯಾಣಿಸಿ.", "ಎಲ್ಲಿಂದ", "ಎಲ್ಲಿಗೆ", "ಹುಡುಕಿ", "ಹುಡುಕಿ", "ಪ್ರಯಾಣ ನೀಡಿ", "ಪ್ರಯಾಣ ಕೇಳಿ", "ಪ್ರಯಾಣಗಳು", "ವಿನಂತಿಗಳು", "ಪ್ರಯಾಣ ಸಿಗಲಿಲ್ಲ", "ಕೋಡ್ ಕಳುಹಿಸಿ", "ಪರಿಶೀಲಿಸಿ", "ನನ್ನ ಸ್ಥಳ ಬಳಸಿ", "ಹತ್ತುವ ಸ್ಥಳ ನಮೂದಿಸಿ"]
}
export function translate(language, label) {
  const i=words.en.indexOf(label)
  return words[language]?.[i] || label
}
export function indiaMobile(input) {
  const value=input.replace(/[\s()-]/g,"").replace(/^\+91/,"")
  return /^[6-9]\d{9}$/.test(value) ? "+91"+value : ""
}
