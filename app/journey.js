// Translate only supported surfaces. Keep user-entered places and names intact.
export const words = {
  en: ["Where to?", "Find a ride with your community.", "From", "To", "Find rides", "Search", "Offer a ride", "Request a ride", "Available rides", "Ride requests", "No matches yet", "Send code", "Verify code", "Use my location", "Type a pickup", "Explore", "My rides", "Drive", "Directory", "Post ride", "Your profile", "Display name", "Save profile", "Community directory", "My groups", "Refresh", "No rides yet", "No listings found", "Request listing", "Clear filters", "Completed", "At pickup", "In progress", "Mobile verified", "Check your messages", "Verify your mobile", "Try again", "Mobile number", "Verification code", "Change number"],
  ta: ["எங்கே செல்ல வேண்டும்?", "உங்கள் குழுவுடன் பயணம் செய்யுங்கள்.", "புறப்படும் இடம்", "சேரும் இடம்", "தேடு", "தேடு", "பயணம் வழங்கு", "பயணம் கோரு", "பயணங்கள்", "கோரிக்கைகள்", "பயணம் கிடைக்கவில்லை", "குறியீடு அனுப்பு", "சரிபார்", "என் இடத்தைப் பயன்படுத்து", "ஏறும் இடத்தை உள்ளிடு", "தேடு", "பயணங்கள்", "ஓட்டு", "குழுக்கள்", "பதிவு", "உங்கள் சுயவிவரம்", "காட்டப்படும் பெயர்", "சேமி", "குழுக்களின் பட்டியல்", "என் குழுக்கள்", "புதுப்பி", "பயணங்கள் இல்லை", "குழுக்கள் இல்லை", "குழுவைச் சேர்", "வடிகட்டிகளை நீக்கு", "முடிந்தது", "வந்துவிட்டார்", "பயணத்தில்", "மொபைல் எண் சரிபார்க்கப்பட்டது", "குறுஞ்செய்தியைப் பாருங்கள்", "மொபைல் எண்ணைச் சரிபார்க்கவும்", "மீண்டும் முயலவும்", "மொபைல் எண்", "சரிபார்ப்புக் குறியீடு", "எண்ணை மாற்றவும்"],
  kn: ["ಎಲ್ಲಿಗೆ ಹೋಗಬೇಕು?", "ನಿಮ್ಮ ಸಮುದಾಯದೊಂದಿಗೆ ಪ್ರಯಾಣಿಸಿ.", "ಎಲ್ಲಿಂದ", "ಎಲ್ಲಿಗೆ", "ಹುಡುಕಿ", "ಹುಡುಕಿ", "ಪ್ರಯಾಣ ನೀಡಿ", "ಪ್ರಯಾಣ ಕೇಳಿ", "ಪ್ರಯಾಣಗಳು", "ವಿನಂತಿಗಳು", "ಪ್ರಯಾಣ ಸಿಗಲಿಲ್ಲ", "ಕೋಡ್ ಕಳುಹಿಸಿ", "ಪರಿಶೀಲಿಸಿ", "ನನ್ನ ಸ್ಥಳ ಬಳಸಿ", "ಹತ್ತುವ ಸ್ಥಳ ನಮೂದಿಸಿ", "ಹುಡುಕಿ", "ಸವಾರಿಗಳು", "ಚಾಲನೆ", "ಗುಂಪುಗಳು", "ಸೇರಿಸಿ", "ನಿಮ್ಮ ಪ್ರೊಫೈಲ್", "ಪ್ರದರ್ಶನ ಹೆಸರು", "ಉಳಿಸಿ", "ಗುಂಪುಗಳ ಪಟ್ಟಿ", "ನನ್ನ ಗುಂಪುಗಳು", "ನವೀಕರಿಸಿ", "ಸವಾರಿಗಳಿಲ್ಲ", "ಗುಂಪುಗಳಿಲ್ಲ", "ಗುಂಪನ್ನು ಸೇರಿಸಿ", "ಫಿಲ್ಟರ್ ತೆರವುಗೊಳಿಸಿ", "ಮುಗಿದಿದೆ", "ತಲುಪಿದ್ದಾರೆ", "ಪ್ರಯಾಣದಲ್ಲಿ", "ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಪರಿಶೀಲಿಸಲಾಗಿದೆ", "ಸಂದೇಶಗಳನ್ನು ನೋಡಿ", "ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ಪರಿಶೀಲಿಸಿ", "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ", "ಮೊಬೈಲ್ ಸಂಖ್ಯೆ", "ಪರಿಶೀಲನಾ ಕೋಡ್", "ಸಂಖ್ಯೆ ಬದಲಿಸಿ"]
}
export function translate(language, label) {
  const i=words.en.indexOf(label)
  return words[language]?.[i] || label
}
export function indiaMobile(input) {
  const value=input.replace(/[\s()-]/g,"").replace(/^\+91/,"")
  return /^[6-9]\d{9}$/.test(value) ? "+91"+value : ""
}
