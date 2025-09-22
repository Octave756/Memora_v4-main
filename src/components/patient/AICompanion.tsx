import React, { useState, useRef, useEffect, useCallback } from 'react';
import { getAICompanionChatResponse, isGeminiConfigured, missingApiKeyError } from '../../services/geminiService';
import MicrophoneIcon from '../icons/MicrophoneIcon';
import speechRecognition from '../../services/speechRecognition';
import { useAppContext } from '../../context/AppContext';
import sttService from '../../services/sttService';


// fix: Add types for browser-specific Speech Recognition API
declare global {
  interface Window {
    SpeechRecognition: any;
    webkitSpeechRecognition: any;
  }
}

interface AICompanionProps {
  onBack: () => void;
}

interface Message {
  text: string;
  sender: 'user' | 'ai';
}

const AICompanion: React.FC<AICompanionProps> = ({ onBack }) => {
  const [messages, setMessages] = useState<Message[]>(() => [
    { sender: 'ai', text: isGeminiConfigured ? "Hello! I'm Digi, your friendly companion. How are you feeling today?" : missingApiKeyError }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [sendTranscriptOnEnd, setSendTranscriptOnEnd] = useState(false);
  const [supportsSpeech, setSupportsSpeech] = useState(false);
  const recognitionRef = useRef<any>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);
  

  const handleSend = useCallback(async () => {
    if (input.trim() === '' || isLoading) return;
    const userMessage: Message = { text: input, sender: 'user' };
    setMessages(prev => [...prev, userMessage]);
    const textToSend = input;
    setInput('');
    setIsLoading(true);
    const aiResponseText = await getAICompanionChatResponse(textToSend);
    const aiMessage: Message = { text: aiResponseText, sender: 'ai' };
    setMessages(prev => [...prev, aiMessage]);
    setIsLoading(false);
  }, [input, isLoading]);

  // This effect triggers sending the message when speech recognition ends.
  useEffect(() => {
    if (sendTranscriptOnEnd) {
      if (input.trim() !== '') {
        handleSend();
      }
      setSendTranscriptOnEnd(false); // Reset the trigger
    }
  }, [sendTranscriptOnEnd, input, handleSend]);

  // Set up speech recognition
  useEffect(() => {
    const hasWeb = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const isNative = speechRecognition.isNativePlatform();
    setSupportsSpeech(!!hasWeb || isNative);

    // For web keep existing recognitionRef behavior for continuous UX
    if (hasWeb) {
      const SpeechRecognitionAPI = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      try {
        const recognition = new SpeechRecognitionAPI();
        recognition.continuous = false;
        recognition.lang = 'en-US';
        recognition.interimResults = false;
        recognition.onstart = () => setIsListening(true);
        recognition.onend = () => { setIsListening(false); setSendTranscriptOnEnd(true); };
        recognition.onresult = (event: any) => setInput(event.results[event.results.length - 1][0].transcript);
        recognition.onerror = (event: any) => { console.error('Speech recognition error:', event.error); setIsListening(false); };
        recognitionRef.current = recognition;
      } catch (e) {
        // ignore
      }
    }

    return () => {
      if (recognitionRef.current) recognitionRef.current.stop && recognitionRef.current.stop();
    };
  }, []);


  const { dispatch } = useAppContext();

  const handleListen = async () => {
    // Native-priority: prefer native speech recognition plugin. If unavailable,
    // prefer native recorder plugin as a fallback (more reliable on devices).
    try {
      if (speechRecognition.isNativePlatform()) {
        const Cap: any = (window as any).Capacitor;
        // Try native speech recognition plugin first
        if (Cap?.Plugins?.SpeechRecognition && typeof Cap.Plugins.SpeechRecognition.startListening === 'function') {
          const res = await speechRecognition.startListeningOnce();
          if (res.success && res.transcript) {
            setInput(res.transcript);
            setSendTranscriptOnEnd(true);
            return;
          }
          // fallthrough to recorder if speech plugin didn't return transcript
        }

        // If no native speech plugin, try native recorder plugin
        const recorder = await import('../../services/recorder');
        if (recorder && typeof recorder.isNativeRecordingAvailable === 'function' && recorder.isNativeRecordingAvailable()) {
          // If already listening and native recorder is active, stop it
          if (isListening) {
            const stopRes = await recorder.stopNativeRecording();
            setIsListening(false);
              if (stopRes.success && stopRes.dataUrl) {
                // Always attempt transcription and send transcript to AI companion.
                try {
                  const tr = await sttService.transcribeFromDataUrl(stopRes.dataUrl);
                  if (tr.success && tr.transcript) {
                    // Put transcript into input and send to AI companion
                    setInput(tr.transcript);
                    setSendTranscriptOnEnd(true);
                  } else {
                    // Do not save audio as a voice message — inform the user and abort.
                    setInput('');
                    alert('Sorry, I could not transcribe your recording. Please try again.');
                  }
                } catch (e) {
                  console.warn('STT transcription failed', e);
                  setInput('');
                  alert('Sorry, transcription failed. Please try again.');
                }
              } else {
                alert('Native recording stopped but no audio returned: ' + (stopRes.error || 'unknown'));
              }
            return;
          }

          // start native recording UI-less
          const startRes = await recorder.startNativeRecording();
          if (!startRes.success) {
            alert('Failed to start native recording: ' + (startRes.error || 'unknown'));
            return;
          }
          // Notify UI that we're listening
          setIsListening(true);
          // Wait for user interaction to stop via the same button
          return;
        }
      }
    } catch (e) {
      console.warn('Native listen attempt failed', e);
    }

    // Web fallback: use existing recognitionRef behavior
    if (!recognitionRef.current) return alert("Sorry, your browser doesn't support voice recognition.");
    if (isListening) recognitionRef.current.stop();
    else { setInput(''); recognitionRef.current.start(); }
  };

  // Enhanced: when stopping we need to handle native recorder stop
  useEffect(() => {
    if (!speechRecognition.isNativePlatform()) return;
    // If we stopped listening and the device was using native recorder, attempt to stop it
    if (!isListening) return;
    // Nothing else here; actual stop handled by pressing the mic button again which toggles isListening
  }, [isListening]);

  return (
    <div className="relative p-4 sm:p-6 bg-slate-900/70 backdrop-blur-xl border border-slate-700/50 rounded-3xl shadow-2xl h-[95vh] flex flex-col">
       <div className="absolute top-3 left-3 w-2 h-2 rounded-full bg-slate-700"></div>
       <div className="absolute bottom-3 right-3 w-2 h-2 rounded-full bg-slate-700"></div>
      
      <header className="flex items-center justify-between pb-4 border-b border-slate-700/50">
        <div className="flex items-center">
            <button onClick={onBack} className="text-slate-400 text-sm p-2 rounded-full hover:bg-slate-800/50 transition-colors mr-2 flex items-center gap-1">
                <span className='text-lg'>&larr;</span> Back
            </button>
            <div className="text-2xl mr-3">❤️</div>
            <div>
                <h2 className="text-xl font-bold text-white">Your Companion, Digi</h2>
                <p className={`text-sm font-semibold ${isGeminiConfigured ? 'text-green-400' : 'text-yellow-400'}`}>
                    {isGeminiConfigured ? 'Online' : 'Limited'}
                </p>
            </div>
        </div>
      </header>
      
      <div className="flex-grow my-2 overflow-y-auto pr-2">
        <div className="space-y-4">
          {messages.map((msg, index) => (
            <div key={index} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-xs lg:max-w-md px-4 py-3 rounded-xl shadow-md ${
                  msg.sender === 'user' ? 'bg-slate-700 text-white' : 'bg-slate-800 text-gray-300'
                }`}
              >
                {msg.text}
              </div>
            </div>
          ))}
          {isLoading && (
             <div className="flex justify-start">
                <div className="bg-slate-800 rounded-xl p-3 shadow-md">
                    <div className="flex items-center space-x-1">
                        <span className="h-2 w-2 bg-slate-400 rounded-full animate-bounce [animation-delay:-0.3s]"></span>
                        <span className="h-2 w-2 bg-slate-400 rounded-full animate-bounce [animation-delay:-0.15s]"></span>
                        <span className="h-2 w-2 bg-slate-400 rounded-full animate-bounce"></span>
                    </div>
                </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      <div className="mt-auto flex items-center border-t border-slate-700/50 pt-4 gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyPress={(e) => e.key === 'Enter' && handleSend()}
          placeholder={isListening ? 'Listening...' : "Type a message..."}
          className="flex-grow min-w-0 px-4 py-3 bg-slate-800/70 border border-slate-700 rounded-full text-white placeholder-slate-400 focus:outline-none focus:border-slate-600 focus:ring-1 focus:ring-slate-600 transition-colors disabled:bg-slate-800/40 disabled:cursor-not-allowed"
          disabled={isLoading || isListening || !isGeminiConfigured}
        />
        {supportsSpeech && recognitionRef.current && (
            <button
              onClick={handleListen}
              disabled={isLoading || !isGeminiConfigured}
              className={`flex-shrink-0 w-12 h-12 rounded-full transition-all duration-200 flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-slate-900 ${
                  isListening 
                  ? 'bg-red-600 text-white animate-pulse focus:ring-red-500' 
                  : 'bg-slate-700 text-slate-300 hover:bg-slate-600 focus:ring-slate-500'
              } disabled:bg-slate-800/40 disabled:cursor-not-allowed`}
              aria-label={isListening ? 'Stop listening' : 'Start listening'}
            >
              <MicrophoneIcon className="w-6 h-6" />
            </button>
        )}
        <button
          onClick={handleSend}
          disabled={isLoading || input.trim() === '' || !isGeminiConfigured}
          className="flex-shrink-0 w-12 h-12 bg-slate-700 text-white font-bold rounded-full disabled:bg-slate-800/40 disabled:cursor-not-allowed hover:bg-slate-600 transition-colors flex items-center justify-center"
          aria-label="Send message"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor"><path d="M3.478 2.405a.75.75 0 00-.926.94l2.432 7.905H13.5a.75.75 0 010 1.5H4.984l-2.432 7.905a.75.75 0 00.926.94 60.519 60.519 0 0018.445-8.986.75.75 0 000-1.218A60.517 60.517 0 003.478 2.405z" /></svg>
        </button>
      </div>
    </div>
  );
};

export default AICompanion;