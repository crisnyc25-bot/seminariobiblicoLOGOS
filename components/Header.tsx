import React from 'react';
import InstitutionalBanner from './InstitutionalBanner';

const Header: React.FC = () => {
  return (
    <header className="w-full">
      <InstitutionalBanner
        variant="header"
        subtitle="Portal Académico · Fundado en 2020"
      />
    </header>
  );
};

export default Header;
