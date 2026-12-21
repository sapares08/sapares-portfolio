export const initialContent = {
  profile: {
    name: 'Sapares',
    role: 'Aspiring Software Developer',
    tagline: 'Ideas are everywhere. I turn them into working systems.',
    photo: '/assets/portrait-upload.png',
    showPhoto: true,
    github: 'https://github.com/sapares08',
    linkedin: 'https://www.linkedin.com/in/sapares-a-78273b423/',
    email: 'sapares08@gmail.com'
  },
  about: { headline: '', body: '' },
  skills: [
    { id: 'python', name: 'Python', category: 'Programming', level: 'Advanced', detail: '' },
    { id: 'mysql', name: 'MySQL', category: 'Database', level: 'Known', detail: '' },
    { id: 'javascript', name: 'JavaScript', category: 'Programming', level: 'Known', detail: '' }
  ],
  projects: [{
    id: 'bill-boss', name: 'BILL BOSS', featured: true,
    description: 'A billing and inventory management app with GST and regular invoicing, custom discounts, customer and purchase records, a live earnings dashboard, low-stock alerts, and daily, monthly and stock reports.',
    technologies: ['HTML', 'CSS', 'JavaScript'],
    logo: '/assets/bill-boss-logo.jpg',
    link: 'https://github.com/sapares08/Billing-System-App',
    demo: ''
  }],
  experiments: [],
  journey: []
};
