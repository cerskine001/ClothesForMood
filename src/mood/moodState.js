// src/mood/moodState.js
import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'mood.current';

const MoodCtx = createContext({ mood: 'neutral', setMood: () => {} });

export function MoodProvider({ children }) {
  const [mood, setMood] = useState('neutral');

  useEffect(() => {
    (async () => {
      const saved = await AsyncStorage.getItem(KEY);
      if (saved) setMood(saved);
    })();
  }, []);

  useEffect(() => {
    AsyncStorage.setItem(KEY, mood).catch(() => {});
  }, [mood]);

  return <MoodCtx.Provider value={{ mood, setMood }}>{children}</MoodCtx.Provider>;
}

export function useMood() {
  return useContext(MoodCtx);
}
