// Intentionally in memory only. Never upload a profile photo before email verification.
const types = ["image/jpeg","image/png","image/webp"];
export function validSignupPhoto(file) {
  return !!file && types.includes(file.type) && file.size>0 && file.size<=5*1024*1024;
}
let pending = null;
export function rememberSignupPhoto(email,file) {
  pending = validSignupPhoto(file) ? {email:String(email).trim().toLowerCase(),file} : null;
}
export function takeSignupPhoto(email) {
  const value=pending;
  pending=null;
  return value?.email===String(email).trim().toLowerCase()?value.file:null;
}
