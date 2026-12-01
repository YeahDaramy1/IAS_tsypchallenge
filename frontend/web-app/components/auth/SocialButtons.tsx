import { AppleIcon, GoogleIcon } from "./icons";

type Props = {
  label: string;
  onSelect: (provider: "Google" | "Apple") => void;
};

export function SocialButtons({ label, onSelect }: Props) {
  return (
    <>
      <div className="auth-divider">
        <span>{label}</span>
      </div>
      <div className="auth-socialRow">
        <button type="button" className="auth-social" onClick={() => onSelect("Google")}>
          <GoogleIcon /> Google
        </button>
        <button type="button" className="auth-social" onClick={() => onSelect("Apple")}>
          <AppleIcon /> Apple
        </button>
      </div>
    </>
  );
}
