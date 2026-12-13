import React from 'react';
import PublicLanding from '../PublicLanding';
import { ThemeMode } from '../../services/themeService';

interface LoginProps {
  onLogin: (role: 'student' | 'teacher' | 'admin', name: string, id: string) => void;
  isDarkMode?: boolean;
  onToggleDarkMode?: () => void;
  themeMode?: ThemeMode;
  onChangeThemeMode?: (mode: ThemeMode) => void;
  isAuthenticatedPreview?: boolean;
  onReturnToPortal?: () => void;
  userDisplayName?: string;
}

const Login: React.FC<LoginProps> = (props) => {
  return <PublicLanding {...props} />;
};

export default Login;
