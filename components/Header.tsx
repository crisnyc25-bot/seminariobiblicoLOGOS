import React from 'react';
import InstitutionalBanner from './InstitutionalBanner';
import { useSiteCmsConfig } from '../services/settingsService';

const Header: React.FC = () => {
  const cms = useSiteCmsConfig();
  return (
    <header className="w-full">
      <InstitutionalBanner
        variant="header"
        subtitle={cms.brand.headerTopSubtitle || 'Portal Académico · Fundado en 2020'}
      />
    </header>
  );
};

export default Header;
