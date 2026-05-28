export interface QuizTemplate {
  id: string
  title: string
  description: string
  questions: {
    text: string
    options: string[]
    correctIndex: number
  }[]
}

export const QUIZ_TEMPLATES: QuizTemplate[] = [
  {
    id: 'web-dev-101',
    title: 'Web Dev 101',
    description: 'Basic HTML, CSS, and JS concepts.',
    questions: [
      {
        text: 'What does HTML stand for?',
        options: ['Hyper Text Preprocessor', 'Hyper Text Markup Language', 'Hyper Text Multiple Language', 'Hyper Tool Multi Language'],
        correctIndex: 1
      },
      {
        text: 'Which CSS property is used to change the background color?',
        options: ['color', 'bgcolor', 'background-color', 'bg-color'],
        correctIndex: 2
      },
      {
        text: 'Inside which HTML element do we put the JavaScript?',
        options: ['<js>', '<scripting>', '<javascript>', '<script>'],
        correctIndex: 3
      }
    ]
  },
  {
    id: 'general-knowledge',
    title: 'General Knowledge',
    description: 'Fun trivia for everyone.',
    questions: [
      {
        text: 'What is the capital of France?',
        options: ['London', 'Berlin', 'Madrid', 'Paris'],
        correctIndex: 3
      },
      {
        text: 'Which planet is known as the Red Planet?',
        options: ['Venus', 'Jupiter', 'Mars', 'Saturn'],
        correctIndex: 2
      },
      {
        text: 'Who painted the Mona Lisa?',
        options: ['Vincent van Gogh', 'Pablo Picasso', 'Leonardo da Vinci', 'Michelangelo'],
        correctIndex: 2
      }
    ]
  },
  {
    id: 'tech-history',
    title: 'Tech History',
    description: 'Classic computing trivia.',
    questions: [
      {
        text: 'What was the first commercially successful personal computer?',
        options: ['Commodore 64', 'Apple II', 'IBM PC', 'Altair 8800'],
        correctIndex: 1
      },
      {
        text: 'Who is often called the first computer programmer?',
        options: ['Alan Turing', 'Ada Lovelace', 'Grace Hopper', 'Charles Babbage'],
        correctIndex: 1
      },
      {
        text: 'In what year was the World Wide Web invented?',
        options: ['1989', '1991', '1995', '1985'],
        correctIndex: 0
      }
    ]
  }
]
