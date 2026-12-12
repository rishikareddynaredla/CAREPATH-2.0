import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './auth/AuthContext.jsx';
import './style.css';

class AppErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error('CAREPATH UI failed to render:', error, info); }
  render() {
    if (this.state.error) return <main style={{maxWidth:680,margin:'12vh auto',padding:28,fontFamily:'system-ui',color:'#173b4b'}}><h1>CAREPATH could not load this screen</h1><p>{this.state.error.message}</p><p>Check that the backend and frontend terminals are running, then reload. If the problem continues, share the browser console error with the project maintainer.</p><button onClick={()=>window.location.reload()}>Reload CAREPATH</button></main>;
    return this.props.children;
  }
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode><AppErrorBoundary><BrowserRouter><AuthProvider><App /></AuthProvider></BrowserRouter></AppErrorBoundary></React.StrictMode>
);
