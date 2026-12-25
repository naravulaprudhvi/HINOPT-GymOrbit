export type ExerciseType = 'strength' | 'cardio' | 'mobility' | 'recovery'

export interface WorkoutExercise {
  name: string
  muscle_group: string
  order: number
  type: ExerciseType
  sets?: string
  reps?: string
  duration_seconds?: number
  rest_seconds?: number
  weight?: string
  instructions?: string
  media_url?: string
}

export interface WorkoutDay {
  day: string
  focus: string
  duration_minutes: number
  warmup: string
  rest_day: boolean
  cooldown: string
  notes: string
  exercises: WorkoutExercise[]
}

export interface StarterTemplate {
  key: string
  name: string
  goal: string
  experience_level: 'beginner' | 'intermediate' | 'advanced'
  weekly_days: number
  schedule: WorkoutDay[]
}

export const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const

function day(name: string, opts: Partial<WorkoutDay> = {}): WorkoutDay {
  return {
    day: name,
    focus: opts.focus || 'Rest & Recovery',
    duration_minutes: opts.duration_minutes ?? (opts.rest_day ? 0 : 45),
    warmup: opts.warmup || (opts.rest_day ? '' : '5-8 min light cardio + dynamic joint mobility'),
    rest_day: Boolean(opts.rest_day),
    cooldown: opts.cooldown || (opts.rest_day ? '' : '5 min static stretching + hydration'),
    notes: opts.notes || '',
    exercises: opts.exercises || []
  }
}

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    key: 'beginner-full-body',
    name: 'Beginner Full-Body Training',
    goal: 'general_fitness',
    experience_level: 'beginner',
    weekly_days: 3,
    schedule: [
      day('Monday', {
        focus: 'Full-Body Foundations A',
        duration_minutes: 45,
        exercises: [
          {name: 'Goblet Squat', muscle_group: 'Legs', order: 1, type: 'strength', sets: '3', reps: '10', rest_seconds: 60, instructions: 'Keep chest tall and heels planted.'},
          {name: 'Incline Push-Up', muscle_group: 'Chest', order: 2, type: 'strength', sets: '3', reps: '10', rest_seconds: 60, instructions: 'Control the lowering phase.'},
          {name: 'Seated Cable Row', muscle_group: 'Back', order: 3, type: 'strength', sets: '3', reps: '12', rest_seconds: 60, instructions: 'Squeeze shoulder blades together.'}
        ]
      }),
      day('Tuesday', {rest_day: true, focus: 'Active Rest & Walk'}),
      day('Wednesday', {
        focus: 'Full-Body Foundations B',
        duration_minutes: 45,
        exercises: [
          {name: 'Dumbbell Romanian Deadlift', muscle_group: 'Hamstrings', order: 1, type: 'strength', sets: '3', reps: '10', rest_seconds: 75},
          {name: 'Dumbbell Shoulder Press', muscle_group: 'Shoulders', order: 2, type: 'strength', sets: '3', reps: '10', rest_seconds: 60},
          {name: 'Plank Hold', muscle_group: 'Core', order: 3, type: 'mobility', sets: '3', duration_seconds: 30, rest_seconds: 45}
        ]
      }),
      day('Thursday', {rest_day: true}),
      day('Friday', {
        focus: 'Full-Body Foundations C',
        duration_minutes: 45,
        exercises: [
          {name: 'Leg Press', muscle_group: 'Legs', order: 1, type: 'strength', sets: '3', reps: '12', rest_seconds: 60},
          {name: 'Lat Pulldown', muscle_group: 'Back', order: 2, type: 'strength', sets: '3', reps: '12', rest_seconds: 60},
          {name: 'Brisk Treadmill Walk', muscle_group: 'Cardio', order: 3, type: 'cardio', duration_seconds: 600, rest_seconds: 30}
        ]
      }),
      day('Saturday', {rest_day: true}),
      day('Sunday', {rest_day: true})
    ]
  },
  {
    key: 'upper-lower',
    name: 'Upper and Lower Body Split',
    goal: 'muscle_gain',
    experience_level: 'intermediate',
    weekly_days: 4,
    schedule: [
      day('Monday', {focus: 'Upper Body Strength', duration_minutes: 55, exercises: [{name: 'Barbell Bench Press', muscle_group: 'Chest', order: 1, type: 'strength', sets: '4', reps: '8', rest_seconds: 90}, {name: 'Bent-Over Row', muscle_group: 'Back', order: 2, type: 'strength', sets: '4', reps: '8', rest_seconds: 90}]}),
      day('Tuesday', {focus: 'Lower Body Strength', duration_minutes: 55, exercises: [{name: 'Back Squat', muscle_group: 'Legs', order: 1, type: 'strength', sets: '4', reps: '8', rest_seconds: 120}, {name: 'Walking Lunges', muscle_group: 'Legs', order: 2, type: 'strength', sets: '3', reps: '12', rest_seconds: 60}]}),
      day('Wednesday', {rest_day: true}),
      day('Thursday', {focus: 'Upper Body Hypertrophy', duration_minutes: 50, exercises: [{name: 'Overhead Dumbbell Press', muscle_group: 'Shoulders', order: 1, type: 'strength', sets: '3', reps: '10', rest_seconds: 75}, {name: 'Assisted Pull-Up', muscle_group: 'Back', order: 2, type: 'strength', sets: '3', reps: '10', rest_seconds: 75}]}),
      day('Friday', {focus: 'Lower Body & Core', duration_minutes: 50, exercises: [{name: 'Romanian Deadlift', muscle_group: 'Hamstrings', order: 1, type: 'strength', sets: '3', reps: '10', rest_seconds: 90}, {name: 'Hanging Knee Raise', muscle_group: 'Core', order: 2, type: 'strength', sets: '3', reps: '12', rest_seconds: 60}]}),
      day('Saturday', {rest_day: true}),
      day('Sunday', {rest_day: true})
    ]
  },
  {
    key: 'push-pull-legs',
    name: 'Push, Pull and Legs',
    goal: 'muscle_gain',
    experience_level: 'intermediate',
    weekly_days: 3,
    schedule: [
      day('Monday', {focus: 'Push (Chest, Shoulders, Triceps)', duration_minutes: 55, exercises: [{name: 'Flat Dumbbell Press', muscle_group: 'Chest', order: 1, type: 'strength', sets: '4', reps: '10', rest_seconds: 75}, {name: 'Lateral Raise', muscle_group: 'Shoulders', order: 2, type: 'strength', sets: '3', reps: '15', rest_seconds: 45}]}),
      day('Tuesday', {rest_day: true}),
      day('Wednesday', {focus: 'Pull (Back, Biceps)', duration_minutes: 55, exercises: [{name: 'Lat Pulldown', muscle_group: 'Back', order: 1, type: 'strength', sets: '4', reps: '10', rest_seconds: 75}, {name: 'Dumbbell Hammer Curl', muscle_group: 'Arms', order: 2, type: 'strength', sets: '3', reps: '12', rest_seconds: 45}]}),
      day('Thursday', {rest_day: true}),
      day('Friday', {focus: 'Legs & Core', duration_minutes: 55, exercises: [{name: 'Barbell Squat', muscle_group: 'Legs', order: 1, type: 'strength', sets: '4', reps: '8', rest_seconds: 90}, {name: 'Calf Raise', muscle_group: 'Calves', order: 2, type: 'strength', sets: '3', reps: '15', rest_seconds: 45}]}),
      day('Saturday', {rest_day: true}),
      day('Sunday', {rest_day: true})
    ]
  },
  {
    key: 'general-fitness',
    name: 'General Fitness',
    goal: 'general_fitness',
    experience_level: 'beginner',
    weekly_days: 4,
    schedule: [
      day('Monday', {focus: 'Strength & Posture', duration_minutes: 40, exercises: [{name: 'Kettlebell Deadlift', muscle_group: 'Full Body', order: 1, type: 'strength', sets: '3', reps: '12', rest_seconds: 60}]}),
      day('Tuesday', {focus: 'Steady Cardio', duration_minutes: 35, exercises: [{name: 'Cycling', muscle_group: 'Cardio', order: 1, type: 'cardio', duration_seconds: 1500, rest_seconds: 0}]}),
      day('Wednesday', {rest_day: true}),
      day('Thursday', {focus: 'Circuit Conditioning', duration_minutes: 40, exercises: [{name: 'Step-Ups', muscle_group: 'Legs', order: 1, type: 'strength', sets: '3', reps: '12', rest_seconds: 45}]}),
      day('Friday', {focus: 'Mobility & Core', duration_minutes: 30, exercises: [{name: 'Thoracic Rotation', muscle_group: 'Spine', order: 1, type: 'mobility', sets: '2', reps: '10', rest_seconds: 30}]}),
      day('Saturday', {rest_day: true}),
      day('Sunday', {rest_day: true})
    ]
  },
  {
    key: 'strength-training',
    name: 'Strength Training',
    goal: 'strength',
    experience_level: 'advanced',
    weekly_days: 4,
    schedule: [
      day('Monday', {focus: 'Squat Primary', duration_minutes: 60, exercises: [{name: 'Barbell Back Squat', muscle_group: 'Legs', order: 1, type: 'strength', sets: '5', reps: '5', rest_seconds: 150, weight: 'Trainer prescribed'}]}),
      day('Tuesday', {focus: 'Bench Primary', duration_minutes: 60, exercises: [{name: 'Barbell Bench Press', muscle_group: 'Chest', order: 1, type: 'strength', sets: '5', reps: '5', rest_seconds: 150}]}),
      day('Wednesday', {rest_day: true}),
      day('Thursday', {focus: 'Deadlift Primary', duration_minutes: 60, exercises: [{name: 'Conventional Deadlift', muscle_group: 'Posterior Chain', order: 1, type: 'strength', sets: '4', reps: '5', rest_seconds: 180}]}),
      day('Friday', {focus: 'Overhead & Back', duration_minutes: 55, exercises: [{name: 'Standing Barbell Press', muscle_group: 'Shoulders', order: 1, type: 'strength', sets: '4', reps: '6', rest_seconds: 120}]}),
      day('Saturday', {rest_day: true}),
      day('Sunday', {rest_day: true})
    ]
  },
  {
    key: 'mobility-recovery',
    name: 'Mobility and Recovery',
    goal: 'mobility',
    experience_level: 'beginner',
    weekly_days: 3,
    schedule: [
      day('Monday', {focus: 'Hip & Ankle Mobility', duration_minutes: 30, exercises: [{name: '90/90 Hip Switches', muscle_group: 'Hips', order: 1, type: 'mobility', sets: '3', reps: '10', rest_seconds: 30}]}),
      day('Tuesday', {rest_day: true}),
      day('Wednesday', {focus: 'Shoulder & Spine Flow', duration_minutes: 30, exercises: [{name: 'Cat-Cow & Thread the Needle', muscle_group: 'Spine', order: 1, type: 'recovery', sets: '3', reps: '8', rest_seconds: 30}]}),
      day('Thursday', {rest_day: true}),
      day('Friday', {focus: 'Full-Body Decompression', duration_minutes: 30, exercises: [{name: 'Foam Roll & Box Breathing', muscle_group: 'Recovery', order: 1, type: 'recovery', duration_seconds: 600, rest_seconds: 0}]}),
      day('Saturday', {rest_day: true}),
      day('Sunday', {rest_day: true})
    ]
  },
  {
    key: 'cardio-conditioning',
    name: 'Cardio Conditioning',
    goal: 'endurance',
    experience_level: 'intermediate',
    weekly_days: 4,
    schedule: [
      day('Monday', {focus: 'Zone 2 Aerobic Base', duration_minutes: 40, exercises: [{name: 'Treadmill Jog / Incline Walk', muscle_group: 'Cardio', order: 1, type: 'cardio', duration_seconds: 1800, rest_seconds: 0}]}),
      day('Tuesday', {focus: 'Rowing Intervals', duration_minutes: 35, exercises: [{name: 'Concept2 Row Intervals', muscle_group: 'Cardio', order: 1, type: 'cardio', sets: '6', duration_seconds: 60, rest_seconds: 60}]}),
      day('Wednesday', {rest_day: true}),
      day('Thursday', {focus: 'Assault Bike Conditioning', duration_minutes: 35, exercises: [{name: 'Stationary Bike Tempo', muscle_group: 'Cardio', order: 1, type: 'cardio', duration_seconds: 1500, rest_seconds: 0}]}),
      day('Friday', {focus: 'Core & Recovery', duration_minutes: 30, exercises: [{name: 'Dead Bug', muscle_group: 'Core', order: 1, type: 'mobility', sets: '3', reps: '12', rest_seconds: 45}]}),
      day('Saturday', {rest_day: true}),
      day('Sunday', {rest_day: true})
    ]
  }
]
