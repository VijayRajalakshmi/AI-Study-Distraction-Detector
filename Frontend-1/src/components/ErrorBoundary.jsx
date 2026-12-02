import { Component } from "react";

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || "Unexpected rendering error." };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="dashboard" style={{ display: "grid", placeItems: "center", padding: "32px" }}>
          <div className="glass-card" style={{ maxWidth: "480px", textAlign: "center" }}>
            <h2 style={{ marginBottom: "10px" }}>Dashboard failed to render</h2>
            <p style={{ color: "#94a3b8", fontSize: "14px", marginBottom: "18px" }}>
              {this.state.message}
            </p>
            <button
              className="primary-button"
              type="button"
              onClick={() => window.location.reload()}
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
