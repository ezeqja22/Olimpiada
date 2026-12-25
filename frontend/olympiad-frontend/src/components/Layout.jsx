import React, { useState, useEffect } from "react";
import Header from "./Header";

function Layout({ children, maxWidth = "1200px", background = "var(--snow)", isFullWidth = false, onSun = false, className = "" }) {
    const [isMobile, setIsMobile] = useState(false);

    useEffect(() => {
        const checkMobile = () => {
            setIsMobile(window.innerWidth <= 768);
        };

        checkMobile();
        window.addEventListener('resize', checkMobile);

        return () => window.removeEventListener('resize', checkMobile);
    }, []);

    return (
        <div className={`ol-layout ${className}`.trim()} style={{
            minHeight: "100vh",
            background: background,
            display: "flex",
            flexDirection: "column"
        }}>
            <Header onSun={onSun} />
            <main className="ol-layout-main" id="main-content" tabIndex={-1} style={{
                flex: 1,
                padding: isFullWidth ? "0" : (isMobile ? "4px" : "32px"),
                maxWidth: isFullWidth ? "none" : maxWidth,
                margin: isFullWidth ? "0" : "0 auto",
                width: "100%",
                boxSizing: "border-box",
                display: isFullWidth ? "flex" : "block",
                flexDirection: isFullWidth ? "column" : "initial"
            }}>
                {children}
            </main>
        </div>
    );
}

export default Layout;
