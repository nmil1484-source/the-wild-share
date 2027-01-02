import { useState, useEffect, useCallback } from 'react'
import { Button } from '@/components/ui/button.jsx'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Input } from '@/components/ui/input.jsx'
import { Label } from '@/components/ui/label.jsx'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog.jsx'
import { Textarea } from '@/components/ui/textarea.jsx'
import { Mountain, ChevronRight, Calendar, Shield, Clock, User, LogOut, Trash2, Settings, Upload, AlertTriangle, FileText, Download, Mail, Send, Star, Menu, X } from 'lucide-react'
import './App.css'
import { authAPI, equipmentAPI, bookingsAPI, identityAPI, messagesAPI, reviewsAPI } from './lib/api'
import BookingRequestDialog from './components/BookingRequestDialog'
import OwnerDashboard from './components/OwnerDashboard'
import Messages from './components/Messages'
import ProfilePage from './components/ProfilePage'
import SavedPage from './components/SavedPage'
import BrowsePage from './components/BrowsePage'
import { AgreementChecks, DocumentText, GuestSignPage, SignedAgreementsDialog } from './components/Agreement'
import { answerTo, useAgreements } from './lib/agreements'
import HelpPage from './components/HelpPage'
import HomeSearch from './components/HomeSearch'
import HeroScene from './components/HeroScene'
import NewVersionNotice from './components/NewVersionNotice'
import PhoneTabs from './components/PhoneTabs'
import FlagDialog from './components/FlagDialog'
import EquipmentCard from './components/EquipmentCard'
import ListingPage from './components/ListingPage'
import { Stars } from './components/Stars'
import ReportPage from './components/ReportPage'
import ReportDialog from './components/ReportDialog'
import AnswerDialog from './components/AnswerDialog'
import { ConditionPhotos, ConditionPhotosDialog } from './components/ConditionPhotos'
import { bookingBadge, CANCELLATION_RULES, dateRange, dateText, feeText, money, phoneText, returnText, useRentalFee, WEAR_RULE } from './lib/bookings'
import { categories } from './lib/categories'
import { uploadPhotos } from './lib/photos'
import { PRIVATE_VIEWS, useNavigation } from './lib/navigation'
import { SavedProvider, useSavedItems } from './lib/saved'
import { ask, tell } from './lib/popups'
import AdminDashboard from './components/AdminDashboard'
import PricingPage from './components/PricingPage'
import BoostSelectionModal from './components/BoostSelectionModal'
import { TermsOfServiceView, PrivacyPolicyView } from './legal_views'

// API URL - use environment variable or fallback to empty string for same-origin
const API_URL = import.meta.env.VITE_API_URL || ''

const localToday = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD

const canReportProblem = (booking) =>
  ['confirmed', 'active', 'completed'].includes(booking.status) && !booking.owner_paid &&
  !booking.problem_status && booking.start_date <= localToday()

function savedUser() {
  try {
    return JSON.parse(localStorage.getItem('user'))
  } catch {
    return null
  }
}

function App() {
  const [user, setUser] = useState(savedUser)
  const [featured, setFeatured] = useState([]) // listings on the home page
  const [myEquipment, setMyEquipment] = useState([])
  const [myBookings, setMyBookings] = useState([])
  const [showAuthDialog, setShowAuthDialog] = useState(false)
  const agreements = useAgreements() // empty while the server has them turned off
  const [signupChecks, setSignupChecks] = useState({})
  const [signedBooking, setSignedBooking] = useState(null)
  const [authMode, setAuthMode] = useState('login') // 'login', 'register', 'forgot-password', 'reset-password'
  const [resetToken, setResetToken] = useState('')
  const [resetEmail, setResetEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const { currentView, pageId, visit, setCurrentView, openListing, openProfile, openSearch } = useNavigation()
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)

  // Auth form state
  const [authForm, setAuthForm] = useState({
    terms_agreed: false,
    email: '',
    password: '',
    first_name: '',
    last_name: '',
    phone: '',
    user_type: 'both'
  })

  // Profile form state
  const [profileForm, setProfileForm] = useState({
    first_name: '',
    last_name: '',
    phone: '',
    email: '',
    bio: '',
    address: '',
    city: '',
    state: '',
    zip_code: '',
    profile_image_url: ''
  })
  const [profileImage, setProfileImage] = useState(null)
  const [profileImagePreview, setProfileImagePreview] = useState('')

  const [bookingRequest, setBookingRequest] = useState(null) // { equipment, dates }
  const [bookingVersion, setBookingVersion] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [startConversation, setStartConversation] = useState(null)
  const [unpaidBooking, setUnpaidBooking] = useState(null)
  const [flagged, setFlagged] = useState(null) // what is being reported, see FlagDialog
  const [answering, setAnswering] = useState(null) // { booking, kind }
  const [photographing, setPhotographing] = useState(null) // { booking, stage }
  const [problemBooking, setProblemBooking] = useState(null)
  const fee = useRentalFee()
  const askToSignIn = useCallback(() => setShowAuthDialog(true), [])
  const saved = useSavedItems(user?.id, askToSignIn)
  const [unreadCount, setUnreadCount] = useState(0)
  const [requestCount, setRequestCount] = useState(0)
  const [showReviewDialog, setShowReviewDialog] = useState(false)
  const [reviewingBooking, setReviewingBooking] = useState(null)
  const [reviewForm, setReviewForm] = useState({
    equipment_rating: 5,
    owner_rating: 5,
    equipment_review: '',
    owner_review: ''
  })

  // Boost purchase states
  const [showBoostModal, setShowBoostModal] = useState(false)
  const [selectedBoostType, setSelectedBoostType] = useState(null)
  const [boostPricing] = useState({
    boost_7_days: { name: 'Boost 7 Days', price: 2.99, duration_days: 7 },
    boost_30_days: { name: 'Boost 30 Days', price: 9.99, duration_days: 30 },
    homepage_featured: { name: 'Homepage Featured', price: 19.99, duration_days: 7 }
  })

  const features = [
    {
      icon: Calendar,
      title: 'Flexible Rentals',
      description: 'Daily, weekly, and monthly rental options available'
    },
    {
      icon: Shield,
      title: 'No Deposit to Pay',
      description: 'Owners set a damage limit, and you are charged only for damage we approve'
    },
    {
      icon: Clock,
      title: 'Simple Requests',
      description: 'Ask for your dates, and the owner accepts or declines'
    }
  ]

  // Load user and equipment on mount
  useEffect(() => {
    const token = localStorage.getItem('access_token')
    // Refresh the saved user from the API if we have a token
    if (token) {
      loadUser()
    }
    loadFeatured()
    
    // Check for password reset token in URL
    const urlParams = new URLSearchParams(window.location.search)
    const resetTokenParam = urlParams.get('token')
    if (resetTokenParam) {
      setResetToken(resetTokenParam)
      setAuthMode('reset-password')
      setShowAuthDialog(true)
      // Clear the token from URL for security
      window.history.replaceState({}, document.title, window.location.pathname)
    }
  }, [])

  // Update profile form when user changes
  useEffect(() => {
    if (user) {
      setProfileForm({
        first_name: user.first_name || '',
        last_name: user.last_name || '',
        phone: user.phone || '',
        email: user.email || '',
        bio: user.bio || '',
        address: user.address || '',
        city: user.city || '',
        state: user.state || '',
        zip_code: user.zip_code || '',
        profile_image_url: user.profile_image_url || ''
      })
    }
  }, [user])

  // Check for Stripe boost success callback
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search)
    const sessionId = urlParams.get('session_id')
    
    if (sessionId && window.location.pathname.includes('/boost/success')) {
      handleBoostSuccess(sessionId)
      // Clean up URL
      window.history.replaceState({}, document.title, '/equipment')
      setCurrentView('equipment')
    }
  }, [])

  // Back from Stripe bank setup
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('payouts')) {
      window.history.replaceState({}, document.title, '/equipment')
      setCurrentView('equipment')
    }
  }, [])

  const loadUser = async () => {
    try {
      const response = await authAPI.getProfile()
      localStorage.setItem('user', JSON.stringify(response.data))
      setUser(response.data)
      if (response.data.user_type === 'owner' || response.data.user_type === 'both') {
        loadMyEquipment()
      }
      loadMyBookings()
    } catch (error) {
      console.error('Failed to load user:', error)
      localStorage.removeItem('access_token')
    }
  }

  const loadFeatured = async () => {
    try {
      const { data } = await equipmentAPI.search({ sort_by: 'featured', limit: 6 })
      setFeatured(data.equipment)
    } catch (error) {
      console.error('Failed to load equipment:', error)
    }
  }

  const loadMyEquipment = async () => {
    try {
      const response = await equipmentAPI.getMyEquipment()
      setMyEquipment(Array.isArray(response.data) ? response.data : [])
    } catch (error) {
      console.error('Failed to load my equipment:', error)
      setMyEquipment([])
    }
  }

  const loadUnreadCount = useCallback(async () => {
    try {
      const response = await messagesAPI.getUnreadCount();
      setUnreadCount(response.data.unread_count || 0);
      setRequestCount(response.data.request_count || 0);
    } catch (error) {
      console.error('Failed to load unread count:', error);
    }
  }, []);

  // Keep the badges fresh while someone is signed in
  useEffect(() => {
    if (!user) return
    loadUnreadCount()
    const timer = setInterval(() => { if (!document.hidden) loadUnreadCount() }, 60000)
    return () => clearInterval(timer)
  }, [user, loadUnreadCount])

  const reportTo = (target) => {
    if (user) setFlagged(target)
    else setShowAuthDialog(true)
  }

  const openConversation = (equipment, partner) => {
    if (!user) {
      setShowAuthDialog(true)
      return
    }
    setStartConversation({
      equipment_id: equipment.id, equipment_name: equipment.name, partner_id: partner.id, partner_name: partner.name
    })
    setCurrentView('messages')
  }

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!reviewingBooking) return;
    
    setLoading(true);
    try {
      await reviewsAPI.createReview(reviewingBooking.id, reviewForm);
      tell('Thank you. Your review is saved.');
      setShowReviewDialog(false);
      setReviewingBooking(null);
      setReviewForm({
        equipment_rating: 5,
        owner_rating: 5,
        equipment_review: '',
        owner_review: ''
      });
      await loadMyBookings();
    } catch (error) {
      tell(error.response?.data?.error || 'Failed to submit review');
    } finally {
      setLoading(false);
    }
  };

  const loadMyBookings = async () => {
    try {
      const response = await bookingsAPI.getMyBookings()
      setMyBookings(Array.isArray(response.data) ? response.data : [])
    } catch (error) {
      console.error('Failed to load bookings:', error)
      setMyBookings([])
    }
  }

  const handleAuth = async (e) => {
    if (authMode === 'register' && !agreements.signup && !authForm.terms_agreed) {
      tell('You must agree to the Terms of Service and Privacy Policy to create an account.');
      return;
    }
    e.preventDefault()
    setLoading(true)
    try {
      if (authMode === 'forgot-password') {
        // Request password reset
        const response = await authAPI.requestPasswordReset({ email: authForm.email })
        tell(response.data.message)
        // In development, show the reset link
        if (response.data.reset_link) {
          console.log('Reset link:', response.data.reset_link)
          console.log('Reset token:', response.data.token)
          // Auto-fill token for testing
          setResetToken(response.data.token)
          setResetEmail(authForm.email)
          setAuthMode('reset-password')
        } else {
          setShowAuthDialog(false)
        }
      } else if (authMode === 'reset-password') {
        // Reset password with token
        await authAPI.resetPassword({ token: resetToken, new_password: authForm.password })
        tell('Your password is changed. You can sign in with it now.')
        setAuthMode('login')
        setResetToken('')
        setAuthForm({ email: resetEmail, password: '', first_name: '', last_name: '', phone: '', user_type: 'both' })
      } else {
        // Normal login or register
        const response = authMode === 'login' 
          ? await authAPI.login({ email: authForm.email, password: authForm.password })
          : await authAPI.register({ ...authForm, agreement: agreements.signup && answerTo(agreements.signup, signupChecks) })
        
        localStorage.setItem('access_token', response.data.access_token)
        localStorage.setItem('user', JSON.stringify(response.data.user))
        setUser(response.data.user)
        setShowAuthDialog(false)
        setAuthForm({ email: '', password: '', first_name: '', last_name: '', phone: '', user_type: 'both' })
        loadFeatured()
        if (response.data.user.user_type === 'owner' || response.data.user.user_type === 'both') {
          loadMyEquipment()
        }
        loadMyBookings()
      }
    } catch (error) {
      tell(error.response?.data?.error || 'Authentication failed')
    } finally {
      setLoading(false)
    }
  }

  const listYourGear = () => {
    setCurrentView('equipment')
    if (user) return
    setAuthMode('register')
    setShowAuthDialog(true)
  }

  const handleStartVerification = async () => {
    setLoading(true);
    try {
      const response = await identityAPI.createVerificationSession();
      // Open Stripe Identity verification in new window
      // Browsers may block a new window here, and then this page goes there itself
      if (!window.open(response.data.url, '_blank')) window.location.href = response.data.url;
      else tell('The ID check opened in a new window. Finish it there, then refresh this page.');
    } catch (error) {
      tell(error.response?.data?.error || 'Failed to start verification');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('access_token')
    localStorage.removeItem('user')
    setUser(null)
    setMyEquipment([])
    setMyBookings([])
    setUnreadCount(0)
    setRequestCount(0)
    // Clear all form state to prevent data leakage
    setProfileForm({ first_name: '', last_name: '', phone: '', email: '', bio: '', address: '', city: '', state: '', zip_code: '', profile_image_url: '' })
    setAuthForm({ email: '', password: '', first_name: '', last_name: '', phone: '', user_type: 'both' })
    setCurrentView('browse')
  }

  const handleProfileImageSelect = (e) => {
    const file = e.target.files[0]
    if (!file) return
    
    // Validate file type
    const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp']
    if (!allowedTypes.includes(file.type)) {
      tell('Invalid file type. Please upload PNG, JPG, GIF, or WEBP')
      return
    }
    
    // Validate file size (5MB)
    if (file.size > 5 * 1024 * 1024) {
      tell('File too large. Maximum size is 5MB')
      return
    }
    
    setProfileImage(file)
    setProfileImagePreview(URL.createObjectURL(file))
  }

  const startBooking = (item, dates) => {
    if (!user) {
      setShowAuthDialog(true)
      return
    }
    setBookingRequest({ equipment: item, dates })
  }

  const closeBookingDialog = () => {
    setBookingRequest(null)
    setUnpaidBooking(null)
    setBookingVersion((version) => version + 1)
    if (user) loadMyBookings()
  }

  const handleRequestSent = () => {
    closeBookingDialog()
    setCurrentView('bookings')
  }

  const handleCancelBooking = async (booking) => {
    const message = booking.status === 'confirmed'
      ? `Cancel this booking? You will get ${money(booking.refund_if_cancelled)} of ${money(booking.total_cost)} back.`
      : 'Cancel this request? You will not be charged.'
    if (!await ask(message, booking.status === 'confirmed' ? 'Cancel Booking' : 'Cancel Request')) return
    try {
      await bookingsAPI.updateStatus(booking.id, 'cancelled')
    } catch (error) {
      tell(error.response?.data?.error || 'Failed to cancel booking')
    }
    await loadMyBookings()
  }

  const handleConfirmReturn = async (booking) => {
    if (!await ask('Did you give this back to the owner? We will record that it was returned today.', 'Yes, I Returned It')) return
    try {
      await bookingsAPI.confirmReturn(booking.id)
    } catch (error) {
      tell(error.response?.data?.error || 'We could not save this. Please try again.')
    }
    await loadMyBookings()
  }

  // Boost purchase handler
  const handleBoostPurchase = async (equipmentId, boostType) => {
    if (!equipmentId) {
      tell('Please select an equipment to boost')
      return
    }
    
    setLoading(true)
    
    try {
      const response = await fetch(`${API_URL}/api/boost/purchase`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('access_token')}`
        },
        body: JSON.stringify({
          equipment_id: equipmentId,
          boost_type: boostType
        })
      })
      
      const data = await response.json()
      
      if (response.ok) {
        // Redirect to Stripe checkout
        window.location.href = data.checkout_url
      } else {
        tell(data.error || 'Failed to create checkout session')
        setLoading(false)
      }
    } catch (error) {
      console.error('Boost purchase error:', error)
      tell('Error creating checkout session: ' + error.message)
      setLoading(false)
    }
  }

  // Handle boost success callback from Stripe
  const handleBoostSuccess = async (sessionId) => {
    setLoading(true)
    
    try {
      const response = await fetch(`${API_URL}/api/boost/success`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('access_token')}`
        },
        body: JSON.stringify({
          session_id: sessionId
        })
      })
      
      const data = await response.json()
      
      if (response.ok) {
        tell(`🎉 Boost activated successfully! Your equipment will be featured until ${new Date(data.expires_at).toLocaleDateString()}`)
        setCurrentView('equipment')
        loadMyEquipment()
        loadFeatured()
      } else {
        tell(data.error || 'Failed to activate boost')
      }
    } catch (error) {
      console.error('Boost success error:', error)
      tell('Error activating boost: ' + error.message)
    } finally {
      setLoading(false)
    }
  }

  const handleUpdateProfile = async (e) => {
    e.preventDefault()
    setLoading(true)
    try {
      let updatedProfileData = { ...profileForm }
      
      // Upload profile image if selected
      if (profileImage) {
        const [address] = await uploadPhotos([profileImage])
        updatedProfileData.profile_image_url = address
      }
      
      const response = await authAPI.updateProfile(updatedProfileData)
      setUser(response.data.user)
      setProfileImage(null)
      setProfileImagePreview('')
      tell('Your profile is saved.')
    } catch (error) {
      tell(error.response?.data?.error || 'Failed to update profile')
    } finally {
      setLoading(false)
    }
  }

  const handleDeleteAccount = async () => {
    if (!await ask('Are you sure you want to delete your account? This cannot be undone.', 'Delete Account')) {
      return
    }
    
    setLoading(true)
    try {
      await authAPI.deleteAccount()
      localStorage.removeItem('access_token')
      setUser(null)
      setMyEquipment([])
      setMyBookings([])
      setCurrentView('browse')
      setShowDeleteConfirm(false)
      tell('Your account is deleted.')
      loadFeatured()
    } catch (error) {
      tell(error.response?.data?.error || 'Failed to delete account')
    } finally {
      setLoading(false)
    }
  }

  // If admin view, show admin dashboard only
  if (currentView === 'admin' && user && user.is_admin) {
    return <AdminDashboard user={user} onExit={() => setCurrentView('home')} onLogout={handleLogout} />
  }

  return (
    <SavedProvider value={saved}>
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      <NewVersionNotice />
      {/* Hero Section */}
      <header className="relative bg-gradient-to-r from-emerald-600 to-teal-600 text-white">
        {currentView === 'home' && <HeroScene />}
        <nav className="relative z-10 container mx-auto px-4 py-3 md:py-6 flex justify-between items-center">
          <h1 className="text-2xl font-bold">
            <button type="button" className="flex items-center gap-2 cursor-pointer whitespace-nowrap" onClick={() => setCurrentView('home')}><Mountain className="h-8 w-8" />The Wild Share</button>
          </h1>
          <div className="flex gap-4 items-center">
            {user ? (
              <>
                {/* Between a phone and a wide screen, the main pages stay in sight and the rest is in the menu */}
                <div className="hidden md:flex xl:hidden gap-1">
                  {[['browse', 'Browse', 0], ['pricing', 'Pricing', 0], ['bookings', 'My Bookings', 0], ['equipment', 'My Equipment', requestCount], ['messages', 'Messages', unreadCount]].map(([view, name, count]) => (
                    <Button key={view} variant="ghost" className={`relative text-white hover:bg-white/20 hover:text-white ${['messages', 'pricing'].includes(view) ? 'hidden lg:inline-flex' : ''}`}
                      onClick={() => { if (view === 'messages') setStartConversation(null); setCurrentView(view) }}>
                      {name}
                      {count > 0 && <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs rounded-full h-5 w-5 flex items-center justify-center">{count}</span>}
                    </Button>
                  ))}
                </div>
                <button
                  className="xl:hidden relative p-2 rounded-md hover:bg-white/20 hover:text-white"
                  aria-label={`${menuOpen ? 'Close menu' : 'Open menu'}${requestCount > 0 ? ', booking requests waiting' : ''}`}
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen(!menuOpen)}
                >
                  {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
                  {unreadCount + requestCount > 0 && !menuOpen && <span className="absolute top-1 right-1 bg-red-500 rounded-full h-3 w-3" />}
                </button>
                {/* A dropdown on phones, a row on larger screens. Picking anything closes it. */}
                <div
                  className={`${menuOpen ? 'flex' : 'hidden'} absolute top-full inset-x-0 z-40 flex-col items-stretch gap-2 p-4 bg-teal-700 shadow-lg xl:static xl:flex xl:flex-row xl:items-center xl:gap-1 xl:p-0 xl:bg-transparent xl:shadow-none`}
                  onClick={() => setMenuOpen(false)}
                >
                <Button variant="ghost" className="text-white hover:bg-white/20 hover:text-white" onClick={() => setCurrentView('browse')}>
                  Browse
                </Button>
                <Button variant="ghost" className="text-white hover:bg-white/20 hover:text-white" onClick={() => setCurrentView('pricing')}>
                  Pricing
                </Button>
                <Button variant="ghost" className="text-white hover:bg-white/20 hover:text-white" onClick={() => setCurrentView('bookings')}>
                  My Bookings
                </Button>
                <Button variant="ghost" className="text-white hover:bg-white/20 hover:text-white" onClick={() => setCurrentView('saved')}>
                  Saved
                </Button>
                <Button variant="ghost" className="text-white hover:bg-white/20 hover:text-white relative" onClick={() => { setStartConversation(null); setCurrentView('messages') }}>
                  <Mail className="h-4 w-4 mr-2" />
                  Messages
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs rounded-full h-5 w-5 flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </Button>
                {(user.user_type === 'owner' || user.user_type === 'both') && (
                  <Button variant="ghost" className="text-white hover:bg-white/20 hover:text-white relative" onClick={() => setCurrentView('equipment')}>
                    My Equipment
                    {requestCount > 0 && (
                      <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs rounded-full h-5 w-5 flex items-center justify-center">
                        {requestCount}<span className="sr-only"> new requests</span>
                      </span>
                    )}
                  </Button>
                )}
                <button 
                  className="flex items-center justify-center gap-2 px-3 py-2 rounded-md hover:bg-white/20 hover:text-white transition-colors cursor-pointer"
                  onClick={() => setCurrentView('profile')}
                >
                  <User className="h-5 w-5" />
                  <span>{user.first_name}</span>
                </button>
                <Button variant="ghost" className={`text-white hover:bg-white/20 hover:text-white ${user.is_admin ? 'xl:hidden' : ''}`} onClick={() => setCurrentView('report')}>
                  Report
                </Button>
                {user.is_admin && (
                  <Button variant="outline" className="bg-transparent text-white border-white hover:bg-white/20 hover:text-white" onClick={() => setCurrentView('admin')}>
                    <Shield className="h-4 w-4 mr-2" />
                    Admin
                  </Button>
                )}
                <Button variant="secondary" size="sm" onClick={handleLogout}>
                  <LogOut className="h-4 w-4 mr-2" />
                  Logout
                </Button>
                </div>
              </>
            ) : (
              <>
              <div className="hidden md:flex gap-1">
                {[['browse', 'Browse'], ['pricing', 'Pricing'], ['faq', 'Help']].map(([view, name]) => (
                  <Button key={view} variant="ghost" className="text-white hover:bg-white/20 hover:text-white" onClick={() => setCurrentView(view)}>{name}</Button>
                ))}
                <Button className="bg-amber-400 font-semibold text-white hover:bg-amber-300" onClick={listYourGear}>List Your Gear</Button>
              </div>
              <Dialog open={showAuthDialog} onOpenChange={setShowAuthDialog}>
                <DialogTrigger asChild>
                  <Button variant="secondary">Sign In</Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-md">
                  <DialogHeader>
                    <DialogTitle>
                      {authMode === 'login' && 'Sign In'}
                      {authMode === 'register' && 'Create Account'}
                      {authMode === 'forgot-password' && 'Reset Password'}
                      {authMode === 'reset-password' && 'Set New Password'}
                    </DialogTitle>
                    <DialogDescription>
                      {authMode === 'login' && 'Sign in to book equipment'}
                      {authMode === 'register' && 'Create an account to get started'}
                      {authMode === 'forgot-password' && 'Enter your email to receive a password reset link'}
                      {authMode === 'reset-password' && 'Enter your new password'}
                    </DialogDescription>
                  </DialogHeader>
                  <form onSubmit={handleAuth} className="space-y-4">
                    {authMode === 'register' && (
                      <>
                        <div>
                          <Label htmlFor="first_name">First Name</Label>
                          <Input
                            id="first_name"
                            value={authForm.first_name}
                            onChange={(e) => setAuthForm({...authForm, first_name: e.target.value})}
                            required
                          />
                        </div>
                        <div>
                          <Label htmlFor="last_name">Last Name</Label>
                          <Input
                            id="last_name"
                            value={authForm.last_name}
                            onChange={(e) => setAuthForm({...authForm, last_name: e.target.value})}
                            required
                          />
                        </div>
                      </>
                    )}
                    {(authMode === 'login' || authMode === 'register' || authMode === 'forgot-password') && (
                      <div>
                        <Label htmlFor="email">Email</Label>
                        <Input
                          id="email"
                          type="email"
                          value={authForm.email}
                          onChange={(e) => setAuthForm({...authForm, email: e.target.value})}
                          required
                          disabled={authMode === 'reset-password'}
                        />
                      </div>
                    )}
                    {(authMode === 'login' || authMode === 'register' || authMode === 'reset-password') && (
                      <div>
                        <Label htmlFor="password">{authMode === 'reset-password' ? 'New Password' : 'Password'}</Label>
                        <Input
                          id="password"
                          type="password"
                          value={authForm.password}
                          onChange={(e) => setAuthForm({...authForm, password: e.target.value})}
                          required
                          minLength={authMode === 'login' ? undefined : 8}
                        />
                        {authMode !== 'login' && (
                          <p className="text-sm text-gray-500 mt-1">Password must be at least 8 characters</p>
                        )}
                      </div>
                    )}
                    {authMode === 'register' && agreements.signup && (
                      <div className="space-y-3">
                        <AgreementChecks document={agreements.signup} checks={signupChecks} onChange={setSignupChecks} />
                        <p className="text-sm">
                          Read the <a href="/terms-of-service" target="_blank" rel="noreferrer" className="underline text-emerald-700">Terms of Service</a> and <a href="/privacy-policy" target="_blank" rel="noreferrer" className="underline text-emerald-700">Privacy Policy</a>.
                        </p>
                      </div>
                    )}
                    {authMode === 'register' && !agreements.signup && (
                      <div className="flex items-center space-x-2">
                        <input type="checkbox" id="terms" checked={authForm.terms_agreed} onChange={(e) => setAuthForm({ ...authForm, terms_agreed: e.target.checked })} />
                        <Label htmlFor="terms" className="text-sm font-normal text-muted-foreground">
                          I agree to the{" "}
                          <button type="button" onClick={() => { setShowAuthDialog(false); setCurrentView('terms-of-service'); }} className="underline hover:text-emerald-600">Terms of Service</button> and{" "}
                          <button type="button" onClick={() => { setShowAuthDialog(false); setCurrentView('privacy-policy'); }} className="underline hover:text-emerald-600">Privacy Policy</button>.
                        </Label>
                      </div>
                    )}
                    <Button type="submit" className="w-full" disabled={loading}>
                      {loading ? 'Loading...' : (
                        authMode === 'login' ? 'Sign In' :
                        authMode === 'register' ? 'Create Account' :
                        authMode === 'forgot-password' ? 'Send Reset Link' :
                        'Reset Password'
                      )}
                    </Button>
                    {authMode === 'login' && (
                      <Button
                        type="button"
                        variant="link"
                        className="w-full text-sm"
                        onClick={() => setAuthMode('forgot-password')}
                      >
                        Forgot password?
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="link"
                      className="w-full"
                      onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}
                    >
                      {authMode === 'login' ? 'Need an account? Register' : 
                       authMode === 'register' ? 'Already have an account? Sign in' :
                       'Back to Sign In'}
                    </Button>
                  </form>
                </DialogContent>
              </Dialog>
              </>
            )}
          </div>
        </nav>
        
        {currentView === 'home' && (
          <div className="relative container mx-auto px-4 pt-10 pb-40 md:pt-16 md:pb-56 text-center [text-shadow:0_1px_8px_rgb(2_44_34/0.6)]">
            <h2 className="text-4xl md:text-5xl font-bold mb-6 animate-fade-in">
              Share the Wild, Rent the Adventure
            </h2>
            <p className="text-xl mb-8 text-emerald-50 max-w-2xl mx-auto">
              Rent bikes, kayaks, tents and more from people near you, or earn money from gear you already own.
            </p>
            <HomeSearch onSearch={openSearch} />
            <Button size="lg" className="mt-5 h-12 bg-amber-400 text-base font-semibold text-white hover:bg-amber-300" onClick={listYourGear}>List Your Gear</Button>
            <p className="mt-2 text-sm">Free to list. You pay {feeText(fee)} only when it rents.</p>
          </div>
        )}
      </header>

      {/* Main Content */}
      <div className="container mx-auto px-4 py-8 md:py-12">
        {currentView === 'home' && (
          <>
            {/* Features Section */}
            <div className="grid md:grid-cols-3 gap-8 mb-16">
              {features.map((feature, index) => (
                <Card key={index} className="text-center">
                  <CardHeader>
                    <div className="mx-auto w-12 h-12 bg-emerald-100 rounded-full flex items-center justify-center mb-4">
                      <feature.icon className="h-6 w-6 text-emerald-600" />
                    </div>
                    <CardTitle>{feature.title}</CardTitle>
                    <CardDescription>{feature.description}</CardDescription>
                  </CardHeader>
                </Card>
              ))}
            </div>

            {/* Contract Protection Banner */}
            <div className="bg-gradient-to-r from-emerald-50 to-teal-50 border-2 border-emerald-200 rounded-lg p-5 md:p-8 mb-16">
              <div className="flex flex-col sm:flex-row items-start gap-4">
                <div className="flex-shrink-0">
                  <div className="w-12 h-12 bg-emerald-600 rounded-full flex items-center justify-center">
                    <Shield className="h-6 w-6 text-white" />
                  </div>
                </div>
                <div className="flex-1">
                  <h3 className="text-2xl font-bold text-emerald-900 mb-2">Your Money Is Protected</h3>
                  <p className="text-emerald-800 mb-4">
                    We hold the renter&apos;s money until the day after the return date. If something is wrong with the gear, report it
                    before then, and the owner is not paid until we have looked into it.
                  </p>
                  <div className="grid md:grid-cols-3 gap-4 text-sm">
                    <div className="flex items-start gap-2">
                      <FileText className="h-5 w-5 text-emerald-600 flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold text-emerald-900">Charged Only If Accepted</p>
                        <p className="text-emerald-700">Your card is on hold until the owner says yes</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <Shield className="h-5 w-5 text-emerald-600 flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold text-emerald-900">Before and After Photos</p>
                        <p className="text-emerald-700">Owners photograph the gear before pickup. The time is stamped and nobody can change the photos, so old scratches are on record.</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <Download className="h-5 w-5 text-emerald-600 flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold text-emerald-900">If Plans Change</p>
                        <p className="text-emerald-700">If the owner cancels, you get all your money back, even on the day. If you cancel, it&apos;s a full refund up to 2 days before pickup.</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Featured Equipment Section */}
            {featured.length > 0 && (
              <div className="mb-16">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-3xl font-bold">Available Equipment</h2>
                  <Button 
                    variant="outline" 
                    onClick={() => setCurrentView('browse')}
                    className="text-emerald-600 border-emerald-600 hover:bg-emerald-50"
                  >
                    View All
                    <ChevronRight className="ml-2 h-4 w-4" />
                  </Button>
                </div>
                <div className="grid md:grid-cols-3 gap-6">
                  {featured.map((item) => (
                    <EquipmentCard key={item.id} item={item} onOpen={openListing} />
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {currentView === 'listing' && (
          <ListingPage
            key={pageId}
            listingId={pageId}
            user={user}
            version={bookingVersion}
            onBack={() => setCurrentView('browse')}
            onManage={() => setCurrentView('equipment')}
            onRequest={startBooking}
            onMessage={openConversation}
            onOpen={openListing}
            onOpenProfile={openProfile}
            onReport={reportTo}
          />
        )}

        {PRIVATE_VIEWS.includes(currentView) && !user && (
          <div className="text-center py-12 space-y-4">
            <p className="text-muted-foreground">Sign in to see this page.</p>
            <Button className="bg-emerald-600 hover:bg-emerald-700" onClick={() => setShowAuthDialog(true)}>Sign In</Button>
          </div>
        )}

        {currentView === 'person' && <ProfilePage key={pageId} userId={pageId} viewerId={user?.id} onOpen={openListing} onReport={reportTo} />}

        {currentView === 'saved' && user && <SavedPage onOpen={openListing} onBrowse={() => setCurrentView('browse')} />}

        {currentView === 'browse' && <BrowsePage key={visit} onOpen={openListing} />}

        {currentView === 'equipment' && user && (
          <OwnerDashboard
            user={user}
            onUserChange={(saved) => { localStorage.setItem('user', JSON.stringify(saved)); setUser(saved) }}
            listings={myEquipment}
            fee={fee}
            onListingsChange={() => { loadMyEquipment(); loadFeatured() }}
            onOpen={openListing}
            onMessage={openConversation}
            requestCount={requestCount}
            onAnswered={loadUnreadCount}
            onBoost={() => setCurrentView('pricing')}
          />
        )}

        {currentView === 'bookings' && user && (
          <div className="max-w-4xl mx-auto">
            <h2 className="text-3xl font-bold mb-8">My Bookings</h2>
            <div className="space-y-4">
              {myBookings.map((booking) => (
                <Card key={booking.id}>
                  <CardHeader>
                    <div className="flex justify-between items-start">
                      <div>
                        <CardTitle>{booking.equipment?.name}</CardTitle>
                        <CardDescription>
                          {dateRange(booking.start_date, booking.end_date)} ({booking.total_days} {booking.total_days === 1 ? 'day' : 'days'})
                        </CardDescription>
                        <div className="mt-2 space-y-1">
                          <p className="text-sm">
                            <strong>Rental price:</strong> {money(booking.total_cost)}{booking.refund_amount > 0 && ` (${money(booking.refund_amount)} refunded)`}
                          </p>
                          {booking.deposit_amount > 0 && (
                            <p className="text-sm">
                              <strong>Damage limit:</strong> up to {money(booking.deposit_amount)}, charged only for approved damage
                            </p>
                          )}
                          {booking.late_daily_fee > 0 && ['confirmed', 'active'].includes(booking.status) && (
                            <p className="text-sm">
                              <strong>Due back:</strong> by the end of {dateText(booking.due_back)}{booking.extended_to && ' (the owner gave you more time)'}. After that, {money(booking.late_daily_fee)} for each late day.
                            </p>
                          )}
                          {booking.owner && booking.paid && (
                            <p className="text-sm">
                              <strong>Owner:</strong> {booking.owner.name}{booking.owner.phone && `, ${phoneText(booking.owner.phone)}`}
                            </p>
                          )}
                          {booking.pickup_address && (
                            <p className="text-sm"><strong>Pickup address:</strong> {booking.pickup_address}</p>
                          )}
                          {booking.status === 'unpaid' && (
                            <p className="text-sm">Add a card to send this request to the owner.</p>
                          )}
                          {booking.status === 'pending' && (
                            <p className="text-sm">Your card is on hold. You are charged only if the owner accepts.</p>
                          )}
                          {returnText(booking) && <p className="text-sm"><strong>Return:</strong> {returnText(booking)}</p>}
                          {booking.problem_status && (
                            <p className="text-sm">
                              {booking.problem_status === 'open' ? 'We are looking into the problem you reported.' : 'We finished reviewing the problem you reported.'}
                            </p>
                          )}
                          {booking.damage_status && booking.damage_status !== 'rejected' && (
                            <p className="text-sm">
                              <strong>Damage report:</strong> {money(booking.damage_amount)}, {booking.damage_status === 'charged' ? 'charged to your card' : 'under review, not charged'}. {booking.damage_note}
                            </p>
                          )}
                          {booking.damage_status && booking.damage_status !== 'rejected' && booking.damage_answer && <p className="text-sm break-words"><strong>Your answer:</strong> {booking.damage_answer}</p>}
                          {booking.late_status && booking.late_status !== 'rejected' && (
                            <p className="text-sm">
                              <strong>Late return:</strong> {money(booking.late_amount)}, {booking.late_status === 'charged' ? 'charged to your card' : 'under review, not charged'}. {booking.late_note}
                            </p>
                          )}
                          {booking.late_status && booking.late_status !== 'rejected' && booking.late_answer && <p className="text-sm break-words"><strong>Your answer:</strong> {booking.late_answer}</p>}
                          <ConditionPhotos booking={booking} />
                          {booking.renter_review && (
                            <p className="text-sm flex flex-wrap items-center gap-2">
                              <strong>{booking.renter_review.reviewer_name} reviewed you:</strong> <Stars value={booking.renter_review.rating} /> {booking.renter_review.text}
                            </p>
                          )}
                          <Badge className={bookingBadge(booking).color}>
                            {bookingBadge(booking).label}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  </CardHeader>
                  <CardFooter className="flex gap-2 flex-wrap">
                    {booking.status === 'unpaid' && (
                      <Button size="sm" onClick={() => setUnpaidBooking(booking)}>Add Card</Button>
                    )}
                    <Button variant="outline" size="sm" onClick={() => openConversation(booking.equipment, booking.owner)}>Message Owner</Button>
                    {agreements.rental && booking.status !== 'unpaid' && (
                      <Button variant="outline" size="sm" onClick={() => setSignedBooking(booking)}>Agreements</Button>
                    )}
                    {['damage', 'late'].map((kind) => booking[`${kind}_status`] === 'requested' && !booking[`${kind}_answer`] && (
                      <Button key={kind} size="sm" onClick={() => setAnswering({ booking, kind })}>Answer {kind === 'damage' ? 'Damage' : 'Late'} Report</Button>
                    ))}
                    {booking.renter_photo_stage && (
                      <Button variant="outline" size="sm" onClick={() => setPhotographing({ booking, stage: booking.renter_photo_stage })}>Add {booking.renter_photo_stage === 'pickup' ? 'Pickup' : 'Return'} Photos</Button>
                    )}
                    {booking.can_confirm_return && (
                      <Button size="sm" onClick={() => handleConfirmReturn(booking)}>I Returned It</Button>
                    )}
                    {canReportProblem(booking) && (
                      <Button variant="outline" size="sm" onClick={() => setProblemBooking(booking)}>Report a Problem</Button>
                    )}
                    {(['unpaid', 'pending'].includes(booking.status) || (booking.status === 'confirmed' && booking.start_date >= localToday())) && (
                      <Button variant="outline" size="sm" onClick={() => handleCancelBooking(booking)}>
                        {booking.status === 'confirmed' ? 'Cancel Booking' : 'Cancel Request'}
                      </Button>
                    )}
                    {booking.can_review && (
                      <Button
                        variant="default"
                        size="sm"
                        onClick={() => {
                          setReviewingBooking(booking);
                          setShowReviewDialog(true);
                        }}
                      >
                        <Star className="h-4 w-4 mr-2" />
                        Leave Review
                      </Button>
                    )}
                  </CardFooter>
                </Card>
              ))}
              {myBookings.length === 0 && (
                <p className="text-center text-muted-foreground py-8">
                  No bookings yet. Browse equipment to make your first booking!
                </p>
              )}
            </div>
          </div>
        )}

        {currentView === 'messages' && user && (
          <Messages user={user} start={startConversation} onChange={loadUnreadCount} onReport={reportTo} onOpenListing={openListing} />
        )}

        {currentView === 'profile' && user && (
          <div className="max-w-4xl mx-auto">
            <h2 className="text-3xl font-bold mb-8">Profile Settings</h2>
            
            {/* Profile Information Card */}
            <Card className="mb-8">
              <CardHeader>
                <CardTitle>Profile Information</CardTitle>
                <CardDescription>Update your personal information and profile details</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleUpdateProfile} className="space-y-6">
                  {/* Profile Photo Section */}
                  <div className="flex items-center gap-6 pb-6 border-b">
                    <div className="w-24 h-24 rounded-full bg-slate-200 flex items-center justify-center overflow-hidden">
                      {profileForm.profile_image_url ? (
                        <img src={profileForm.profile_image_url} alt="Profile" className="w-full h-full object-cover" />
                      ) : (
                        <User className="h-12 w-12 text-slate-400" />
                      )}
                    </div>
                    <div className="flex-1">
                      <Label htmlFor="profile_image">Profile Photo</Label>
                      <div className="mt-2">
                        <Input
                          id="profile_image"
                          type="file"
                          accept="image/png,image/jpeg,image/jpg,image/gif,image/webp"
                          onChange={handleProfileImageSelect}
                          className="cursor-pointer"
                        />
                        <p className="text-xs text-muted-foreground mt-1">Max 5MB (PNG, JPG, GIF, WEBP)</p>
                        {profileImagePreview && (
                          <div className="mt-3">
                            <p className="text-sm font-medium mb-2">New Photo Preview:</p>
                            <div className="w-32 h-32 rounded-full overflow-hidden border-2 border-emerald-500">
                              <img src={profileImagePreview} alt="Preview" className="w-full h-full object-cover" />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Basic Information */}
                  <div className="space-y-4">
                    <h3 className="text-lg font-semibold">Basic Information</h3>
                    <div className="grid md:grid-cols-2 gap-4">
                      <div>
                        <Label htmlFor="profile-first_name">First Name</Label>
                        <Input
                          id="profile-first_name"
                          value={profileForm.first_name}
                          onChange={(e) => setProfileForm({...profileForm, first_name: e.target.value})}
                          required
                        />
                      </div>
                      <div>
                        <Label htmlFor="profile-last_name">Last Name</Label>
                        <Input
                          id="profile-last_name"
                          value={profileForm.last_name}
                          onChange={(e) => setProfileForm({...profileForm, last_name: e.target.value})}
                          required
                        />
                      </div>
                    </div>
                    <div className="grid md:grid-cols-2 gap-4">
                      <div>
                        <Label htmlFor="profile-email">Email</Label>
                        <Input
                          id="profile-email"
                          type="email"
                          value={profileForm.email}
                          disabled
                          className="bg-slate-100"
                        />
                        <p className="text-xs text-muted-foreground mt-1">Email cannot be changed</p>
                      </div>
                      <div>
                        <Label htmlFor="profile-phone">Phone Number</Label>
                        <Input
                          id="profile-phone"
                          type="tel"
                          placeholder="(555) 123-4567"
                          value={profileForm.phone}
                          maxLength={20}
                          onChange={(e) => setProfileForm({...profileForm, phone: e.target.value})}
                        />
                        <p className="text-xs text-muted-foreground mt-1">Owners get it when they accept your booking. If you rent out gear, choose who sees it under My Equipment.</p>
                      </div>
                    </div>
                  </div>

                  {/* Bio Section */}
                  <div className="space-y-4">
                    <h3 className="text-lg font-semibold">About You</h3>
                    <div>
                      <Label htmlFor="profile-bio">Bio</Label>
                      <Textarea
                        id="profile-bio"
                        placeholder="Tell others about yourself, your outdoor interests, and what equipment you have..."
                        value={profileForm.bio}
                        onChange={(e) => setProfileForm({...profileForm, bio: e.target.value})}
                        rows={4}
                        className="resize-none"
                      />
                      <p className="text-xs text-muted-foreground mt-1">This will be visible on your public profile</p>
                    </div>
                  </div>

                  {/* Address Section */}
                  <div className="space-y-4">
                    <h3 className="text-lg font-semibold">Address</h3>
                    <div>
                      <Label htmlFor="profile-address">Street Address</Label>
                      <Input
                        id="profile-address"
                        placeholder="123 Main St"
                        value={profileForm.address}
                        onChange={(e) => setProfileForm({...profileForm, address: e.target.value})}
                      />
                    </div>
                    <div className="grid md:grid-cols-3 gap-4">
                      <div className="md:col-span-1">
                        <Label htmlFor="profile-city">City</Label>
                        <Input
                          id="profile-city"
                          placeholder="San Diego"
                          value={profileForm.city}
                          onChange={(e) => setProfileForm({...profileForm, city: e.target.value})}
                        />
                      </div>
                      <div>
                        <Label htmlFor="profile-state">State</Label>
                        <Input
                          id="profile-state"
                          placeholder="CA"
                          value={profileForm.state}
                          onChange={(e) => setProfileForm({...profileForm, state: e.target.value})}
                        />
                      </div>
                      <div>
                        <Label htmlFor="profile-zip_code">ZIP Code</Label>
                        <Input
                          id="profile-zip_code"
                          placeholder="92101"
                          value={profileForm.zip_code}
                          onChange={(e) => setProfileForm({...profileForm, zip_code: e.target.value})}
                        />
                      </div>
                    </div>
                  </div>

                  <Button type="submit" className="w-full" disabled={loading}>
                    {loading ? 'Saving...' : 'Save Profile Changes'}
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Identity Verification Card */}
            <Card className="mb-8">
              <CardHeader>
                <CardTitle>Identity Verification</CardTitle>
                <CardDescription>
                  {user.is_identity_verified 
                    ? 'Your identity has been verified'
                    : 'Verify your identity to build trust and unlock premium features'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {user.is_identity_verified ? (
                  <div className="flex items-center gap-3 p-4 bg-emerald-50 rounded-lg border border-emerald-200">
                    <Shield className="h-6 w-6 text-emerald-600" />
                    <div>
                      <p className="font-semibold text-emerald-900">Identity Verified</p>
                      <p className="text-sm text-emerald-700">Your identity has been confirmed</p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
                      <p className="text-sm text-blue-900 font-semibold mb-2">Why verify your identity?</p>
                      <ul className="text-sm text-blue-700 space-y-1 list-disc list-inside">
                        <li>Build trust with equipment owners</li>
                        <li>Required for gear with a damage limit over $500</li>
                        <li>Get priority in booking requests</li>
                        <li>Unlock verified badge on your profile</li>
                      </ul>
                    </div>
                    <Button 
                      onClick={handleStartVerification}
                      disabled={loading}
                      className="w-full"
                    >
                      <Shield className="h-4 w-4 mr-2" />
                      {loading ? 'Starting Verification...' : 'Verify My Identity'}
                    </Button>
                    <p className="text-xs text-muted-foreground text-center">
                      Powered by Stripe Identity • Secure & Private • Takes 2-3 minutes
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Account Management Card */}
            <Card className="border-red-200">
              <CardHeader>
                <CardTitle className="text-red-600">Danger Zone</CardTitle>
                <CardDescription>Irreversible account actions</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="flex items-start gap-4 p-4 bg-red-50 rounded-lg border border-red-200">
                    <AlertTriangle className="h-5 w-5 text-red-600 mt-0.5" />
                    <div className="flex-1">
                      <h4 className="font-semibold text-red-900">Delete Account</h4>
                      <p className="text-sm text-red-700 mt-1">
                        Once you delete your account, there is no going back. This removes your listings and personal information.
                      </p>
                      <Dialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
                        <DialogTrigger asChild>
                          <Button variant="destructive" className="mt-4">
                            <Trash2 className="h-4 w-4 mr-2" />
                            Delete My Account
                          </Button>
                        </DialogTrigger>
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>Are you absolutely sure?</DialogTitle>
                            <DialogDescription>
                              This action cannot be undone. Finish or cancel open bookings first.
                            </DialogDescription>
                          </DialogHeader>
                          <div className="space-y-4">
                            <div className="bg-red-50 p-4 rounded-lg border border-red-200">
                              <p className="text-sm text-red-900 font-semibold">This will delete:</p>
                              <ul className="text-sm text-red-700 mt-2 space-y-1 list-disc list-inside">
                                <li>Your profile and personal information</li>
                                <li>All your equipment listings</li>
                                <li>Your saved items</li>
                              </ul>
                              <p className="text-sm text-red-700 mt-2">We keep payment records. Your reviews and messages stay too, without your name on them.</p>
                            </div>
                            <div className="flex gap-2">
                              <Button 
                                variant="destructive" 
                                className="flex-1"
                                onClick={handleDeleteAccount}
                                disabled={loading}
                              >
                                {loading ? 'Deleting...' : 'Yes, Delete My Account'}
                              </Button>
                              <Button 
                                variant="outline" 
                                className="flex-1"
                                onClick={() => setShowDeleteConfirm(false)}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        </DialogContent>
                      </Dialog>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {currentView === 'about' && (
          <div className="max-w-4xl mx-auto">
            <h2 className="text-4xl font-bold mb-6">About The Wild Share</h2>
            
            <div className="prose prose-lg max-w-none space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Our Story</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p>
                    The Wild Share was born from a simple idea: outdoor adventures shouldn't be limited by the cost of equipment. Whether you're a seasoned adventurer or just starting to explore the great outdoors, everyone deserves access to quality gear.
                  </p>
                  <p>
                    We created a community-driven platform where outdoor enthusiasts can share their equipment with others, making adventures more accessible and affordable for everyone. From bikes and camping gear to water sports equipment and power solutions, The Wild Share connects people who have gear with those who need it.
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Our Mission</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p>
                    We believe in the power of sharing. By enabling people to rent equipment from their neighbors and local community members, we're not just making outdoor activities more affordable—we're building connections, reducing waste, and encouraging more people to get outside and explore.
                  </p>
                  <p>
                    Our mission is to make outdoor adventures accessible to everyone while promoting sustainable consumption and community building.
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>How It Works</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div>
                      <h4 className="font-semibold text-lg mb-2">For Renters</h4>
                      <p>Browse available equipment, request your dates, and add a card. You are charged only if the owner accepts. Return the gear in the same condition and there is nothing more to pay.</p>
                    </div>
                    <div>
                      <h4 className="font-semibold text-lg mb-2">For Owners</h4>
                      <p>List your equipment, set your prices, and earn money from gear that would otherwise sit unused. You accept or decline each request, and we pay you the day after the return date.</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Our Values</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-3">
                    <li><strong>Community:</strong> Building connections between outdoor enthusiasts</li>
                    <li><strong>Accessibility:</strong> Making outdoor adventures available to everyone</li>
                    <li><strong>Sustainability:</strong> Promoting equipment sharing to reduce waste</li>
                    <li><strong>Trust:</strong> Creating a safe and reliable platform for both renters and owners</li>
                    <li><strong>Adventure:</strong> Encouraging people to explore and experience the outdoors</li>
                  </ul>
                </CardContent>
              </Card>

              <div className="text-center mt-8">
                <Button size="lg" onClick={() => setCurrentView('browse')} className="bg-emerald-600 hover:bg-emerald-700">
                  Start Browsing Equipment
                </Button>
              </div>
            </div>
          </div>
        )}

        {currentView === 'report' && (
          <ReportPage signedIn={!!user} onSignIn={() => setShowAuthDialog(true)} onReport={reportTo}
            onView={(view) => { if (user) setCurrentView(view); else setShowAuthDialog(true) }} />
        )}

        {currentView === 'contact' && (
          <div className="max-w-2xl mx-auto">
            <h2 className="text-4xl font-bold mb-6">Contact Us</h2>
            
            <Card>
              <CardContent className="pt-6">
                <div className="space-y-6">
                  <div>
                    <h3 className="text-xl font-semibold mb-4">Get in Touch</h3>
                    <p className="text-muted-foreground mb-4">
                      Have questions, feedback, or need help? We'd love to hear from you!
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <Label className="text-lg">Email</Label>
                      <p className="mt-2">
                        <a href="mailto:support@thewildshare.com" className="text-emerald-600 hover:text-emerald-700 text-lg">
                          support@thewildshare.com
                        </a>
                      </p>
                    </div>

                    <div className="pt-4 border-t">
                      <h4 className="font-semibold mb-2">Response Time</h4>
                      <p className="text-muted-foreground">
                        We typically respond within 24-48 hours during business days.
                      </p>
                    </div>

                    <div className="pt-4 border-t">
                      <h4 className="font-semibold mb-2">For Urgent Issues</h4>
                      <p className="text-muted-foreground">
                        If you have an urgent issue with an active rental, please include your booking ID in your email subject line.
                      </p>
                    </div>
                  </div>

                  <div className="text-center pt-6">
                    <Button onClick={() => setCurrentView('browse')} variant="outline">
                      Back to Browse
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {signedBooking && <SignedAgreementsDialog booking={signedBooking} onClose={() => setSignedBooking(null)} />}

        {currentView === 'sign' && <GuestSignPage key={pageId} token={pageId} />}

        {currentView === 'terms' && agreements.rental && (
          <div className="max-w-3xl mx-auto space-y-10">
            {[agreements.rental, agreements.release].map((document) => (
              <section key={document.kind}>
                <h2 className="text-3xl font-bold mb-4">{document.title}</h2>
                <DocumentText text={document.body.replace(/\{\{(\w+)\}\}/g, '($1)')} />
              </section>
            ))}
          </div>
        )}

        {currentView === 'terms' && !agreements.rental && (
          <div className="max-w-4xl mx-auto">
            <h2 className="text-4xl font-bold mb-6">Rental Terms & Conditions</h2>
            
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Agreement Overview</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p>
                    By using The Wild Share platform and booking equipment, you agree to the following terms and conditions. Please read carefully before proceeding with any rental.
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>1. Renter Responsibilities</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <h4 className="font-semibold">Liability</h4>
                    <p className="text-muted-foreground">The renter assumes ALL responsibility for the equipment during the rental period. This includes any damage, loss, theft, or accidents involving the equipment.</p>
                  </div>
                  <div>
                    <h4 className="font-semibold">Proper Use</h4>
                    <p className="text-muted-foreground">Equipment must be used only for its intended purpose and in accordance with all safety guidelines and manufacturer instructions.</p>
                  </div>
                  <div>
                    <h4 className="font-semibold">Care and Maintenance</h4>
                    <p className="text-muted-foreground">Renters must take reasonable care of the equipment and protect it from damage, theft, and misuse.</p>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>2. Damage and Loss</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p>The renter is responsible for:</p>
                  <ul className="list-disc pl-6 space-y-2 text-muted-foreground">
                    <li>Any damage to the equipment beyond normal wear and tear</li>
                    <li>Full replacement cost if equipment is lost or stolen</li>
                    <li>Repair costs for damaged equipment</li>
                    <li>Any costs incurred due to improper use or negligence</li>
                  </ul>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>3. Damage Limit</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <h4 className="font-semibold">How It Works</h4>
                    <p className="text-muted-foreground">Renters do not pay a deposit. Each owner sets a damage limit, which is shown before you send a booking request. Your card is saved, and the limit is the most it can be charged if the item is damaged, lost or not returned.</p>
                  </div>
                  <div>
                    <h4 className="font-semibold">Refund Policy</h4>
                    <p className="text-muted-foreground">Nothing is charged when the equipment comes back in its original condition (normal wear and tear excepted).</p>
                  </div>
                  <div>
                    <h4 className="font-semibold">Wear and Damage</h4>
                    <p className="text-muted-foreground">{WEAR_RULE}</p>
                  </div>
                  <div>
                    <h4 className="font-semibold">Condition Photos</h4>
                    <p className="text-muted-foreground">Owners must add photos before the equipment leaves, and photos of the damage before they can report it. Renters can add their own at pickup and return. Each photo is stamped with the time, both sides see it, and nobody can change or delete it.</p>
                  </div>
                  <div>
                    <h4 className="font-semibold">Deductions</h4>
                    <p className="text-muted-foreground">Owners can report damage within 14 days of the return date. The renter then has 2 days to give their side. The Wild Share reviews the photos and both sides, and charges only what it approves.</p>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>4. Insurance</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-muted-foreground">
                    The renter is responsible for obtaining appropriate insurance coverage if desired. The Wild Share and equipment owners do not provide insurance coverage for rented equipment. These terms and the damage limit are not insurance, and do not promise that a loss will be paid.
                  </p>
                  <p className="text-muted-foreground">
                    We strongly recommend renters verify their personal insurance policies or obtain rental insurance to cover potential damages, loss, or liability.
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>5. Rental Period and Returns</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <h4 className="font-semibold">On-Time Returns</h4>
                    <p className="text-muted-foreground">Equipment must be returned by the end of the return date and in the same condition as received, normal wear and tear excepted. The late fee is one and a half times the daily price for each day after that, for up to 3 days, unless the owner has agreed to a later return date on The Wild Share. The amount is shown before a request is sent.</p>
                  </div>
                  <div>
                    <h4 className="font-semibold">Late or Missing Equipment</h4>
                    <p className="text-muted-foreground">Owners can report a late return within 14 days of the return date. The Wild Share reviews each report before charging the saved card, and pays the fee to the owner minus the service fee. After 3 days the equipment counts as not returned, and the card can also be charged up to the damage limit.</p>
                  </div>
                  <div>
                    <h4 className="font-semibold">Inspection</h4>
                    <p className="text-muted-foreground">Equipment will be inspected upon return. Any damage or issues will be documented and may result in charges.</p>
                  </div>
                  <div>
                    <h4 className="font-semibold">Cleaning</h4>
                    <p className="text-muted-foreground">Equipment should be returned clean and ready for the next renter. Excessive cleaning fees may apply.</p>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>6. Cancellation Policy</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-muted-foreground">You can cancel an unanswered request at any time without being charged. Once the owner has accepted:</p>
                  <ul className="list-disc pl-6 space-y-2 text-muted-foreground">
                    {CANCELLATION_RULES.map(([when, refund]) => (
                      <li key={when}>{when}: {refund}</li>
                    ))}
                  </ul>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>7. Safety and Compliance</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-muted-foreground">
                    Renters must comply with all applicable laws, regulations, and safety requirements when using rented equipment. This includes but is not limited to:
                  </p>
                  <ul className="list-disc pl-6 space-y-2 text-muted-foreground">
                    <li>Wearing appropriate safety gear</li>
                    <li>Following manufacturer guidelines</li>
                    <li>Obtaining necessary permits or licenses</li>
                    <li>Respecting property rights and environmental regulations</li>
                  </ul>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>8. Limitation of Liability</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-muted-foreground">
                    The Wild Share acts as a platform connecting equipment owners with renters. We are not responsible for:
                  </p>
                  <ul className="list-disc pl-6 space-y-2 text-muted-foreground">
                    <li>Equipment condition, quality, or suitability</li>
                    <li>Injuries or accidents resulting from equipment use</li>
                    <li>Disputes between renters and owners</li>
                    <li>Loss or damage to personal property</li>
                  </ul>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>9. Dispute Resolution</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-muted-foreground">
                    In case of disputes regarding equipment condition, damage, or other rental issues, both parties agree to:
                  </p>
                  <ul className="list-disc pl-6 space-y-2 text-muted-foreground">
                    <li>First attempt to resolve the issue directly</li>
                    <li>Contact The Wild Share support for mediation if needed</li>
                    <li>Provide documentation (photos, receipts, etc.) to support claims</li>
                  </ul>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>10. Acceptance of Terms</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-muted-foreground">
                    By proceeding with a booking, you acknowledge that you have read, understood, and agree to be bound by these rental terms and conditions.
                  </p>
                </CardContent>
              </Card>

              <div className="text-center mt-8">
                <Button onClick={() => setCurrentView('browse')} variant="outline">
                  Back to Browse
                </Button>
              </div>
            </div>
          </div>
        )}

        {currentView === 'faq' && <HelpPage fee={fee} onReport={() => setCurrentView('report')} />}

        {currentView === 'pricing' && (
          <PricingPage
            onList={listYourGear}
            onBrowse={() => setCurrentView('browse')}
            onBoostClick={(boostType) => {
              if (!user) {
                setShowAuthDialog(true)
                return
              }
              setSelectedBoostType(boostType)
              setShowBoostModal(true)
            }}
          />
        )}

        {currentView === 'terms-of-service' && (
          agreements.signup ? (
            <div className="max-w-3xl mx-auto">
              <h2 className="text-3xl font-bold mb-4">{agreements.signup.title}</h2>
              <DocumentText text={agreements.signup.body} />
            </div>
          ) : <TermsOfServiceView setCurrentView={setCurrentView} />
        )}

        {currentView === 'privacy-policy' && (
          <PrivacyPolicyView setCurrentView={setCurrentView} />
        )}
      </div>

      {/* Footer */}
      <footer className="bg-slate-900 text-white pt-12 pb-28 md:pb-12">
        <div className="container mx-auto px-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
            <div className="col-span-2 md:col-span-1">
              <div className="flex items-center gap-2 mb-4">
                <Mountain className="h-6 w-6" />
                <span className="text-xl font-bold">The Wild Share</span>
              </div>
              <p className="text-slate-400">
                Share the adventure. Rent premium outdoor gear or list your equipment.
              </p>
            </div>
            <div>
              <h4 className="font-semibold mb-4">Equipment</h4>
              <ul className="space-y-0 md:space-y-2 text-slate-400 [&_button]:py-2 [&_button]:text-left [&_a]:inline-block [&_a]:py-2 md:[&_button]:py-0 md:[&_a]:py-0">
                {categories.filter((category) => category.id !== 'all').map((category) => (
                  <li key={category.id}><button onClick={() => openSearch({ category: category.id })} className="hover:text-white transition-colors">{category.name}</button></li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="font-semibold mb-4">Company</h4>
              <ul className="space-y-0 md:space-y-2 text-slate-400 [&_button]:py-2 [&_button]:text-left [&_a]:inline-block [&_a]:py-2 md:[&_button]:py-0 md:[&_a]:py-0">
                <li><button onClick={() => setCurrentView('about')} className="hover:text-white transition-colors">About Us</button></li>
                <li><button onClick={() => setCurrentView('contact')} className="hover:text-white transition-colors">Contact</button></li>
                <li><button onClick={() => setCurrentView('terms')} className="hover:text-white transition-colors">Rental Terms</button></li>
                <li><button onClick={() => setCurrentView('faq')} className="hover:text-white transition-colors">Help</button></li>
                <li><button onClick={() => setCurrentView('report')} className="hover:text-white transition-colors">Report a Problem</button></li>
                <li><button onClick={() => setCurrentView('terms-of-service')} className="hover:text-white transition-colors">Terms of Service</button></li>
                <li><button onClick={() => setCurrentView('privacy-policy')} className="hover:text-white transition-colors">Privacy Policy</button></li>
              </ul>
            </div>
            <div className="col-span-2 md:col-span-1">
              <h4 className="font-semibold mb-4">Contact</h4>
              <ul className="space-y-0 md:space-y-2 text-slate-400 [&_button]:py-2 [&_button]:text-left [&_a]:inline-block [&_a]:py-2 md:[&_button]:py-0 md:[&_a]:py-0">
                <li><a href="mailto:support@thewildshare.com" className="break-all hover:text-white transition-colors">support@thewildshare.com</a></li>
              </ul>
            </div>
          </div>
          <div className="border-t border-slate-800 mt-8 pt-8 text-center text-slate-400">
            <p>&copy; {new Date().getFullYear()} The Wild Share. All rights reserved.</p>
          </div>
        </div>
      </footer>

      {/* A listing has its own bar with the price */}
      {currentView !== 'listing' && (
        <PhoneTabs view={currentView} unread={unreadCount} onChange={(view) => { setMenuOpen(false); if (view === 'messages') setStartConversation(null); setCurrentView(view) }} />
      )}

      {flagged && <FlagDialog target={flagged} onClose={() => setFlagged(null)} />}

      {/* Booking Dialog */}
      {answering && <AnswerDialog {...answering} onClose={() => setAnswering(null)} onSent={() => { setAnswering(null); loadMyBookings() }} />}
      {photographing && (
        <ConditionPhotosDialog {...photographing} role="renter" onClose={() => setPhotographing(null)} onDone={() => { setPhotographing(null); loadMyBookings() }} />
      )}
      {problemBooking && (
        <ReportDialog
          booking={problemBooking}
          onClose={() => setProblemBooking(null)}
          onSent={() => { setProblemBooking(null); loadMyBookings() }}
        />
      )}
      {(bookingRequest || unpaidBooking) && (
        <BookingRequestDialog
          equipment={unpaidBooking?.equipment || bookingRequest.equipment}
          dates={bookingRequest?.dates}
          booking={unpaidBooking}
          onClose={closeBookingDialog}
          onSent={handleRequestSent}
        />
      )}

      {/* Review Dialog */}
      <Dialog open={showReviewDialog} onOpenChange={setShowReviewDialog}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Leave a Review</DialogTitle>
            <DialogDescription>
              Share your experience with this equipment and owner
            </DialogDescription>
          </DialogHeader>
          {reviewingBooking && (
            <form onSubmit={handleSubmitReview} className="space-y-6">
              {/* Equipment Rating */}
              <div>
                <Label>Equipment Rating</Label>
                <div className="flex items-center gap-2 mt-2">
                  {[1, 2, 3, 4, 5].map((rating) => (
                    <button
                      key={rating}
                      type="button"
                      onClick={() => setReviewForm({...reviewForm, equipment_rating: rating})}
                      aria-label={`${rating} stars`}
                      className="focus:outline-none focus-visible:ring-2"
                    >
                      <Star
                        className={`h-8 w-8 ${
                          rating <= reviewForm.equipment_rating
                            ? 'fill-yellow-400 text-yellow-400'
                            : 'text-gray-300'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="ml-2 text-sm text-muted-foreground">
                    {reviewForm.equipment_rating} / 5
                  </span>
                </div>
              </div>

              {/* Equipment Review Text */}
              <div>
                <Label htmlFor="equipment_review">Equipment Review (Optional)</Label>
                <Textarea
                  id="equipment_review"
                  placeholder="Tell others about the equipment condition, quality, etc."
                  value={reviewForm.equipment_review}
                  onChange={(e) => setReviewForm({...reviewForm, equipment_review: e.target.value})}
                  rows={3}
                />
              </div>

              {/* Owner Rating */}
              <div>
                <Label>Owner Rating</Label>
                <div className="flex items-center gap-2 mt-2">
                  {[1, 2, 3, 4, 5].map((rating) => (
                    <button
                      key={rating}
                      type="button"
                      onClick={() => setReviewForm({...reviewForm, owner_rating: rating})}
                      aria-label={`${rating} stars`}
                      className="focus:outline-none focus-visible:ring-2"
                    >
                      <Star
                        className={`h-8 w-8 ${
                          rating <= reviewForm.owner_rating
                            ? 'fill-yellow-400 text-yellow-400'
                            : 'text-gray-300'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="ml-2 text-sm text-muted-foreground">
                    {reviewForm.owner_rating} / 5
                  </span>
                </div>
              </div>

              {/* Owner Review Text */}
              <div>
                <Label htmlFor="owner_review">Owner Review (Optional)</Label>
                <Textarea
                  id="owner_review"
                  placeholder="Tell others about your experience with the owner (communication, pickup, etc.)"
                  value={reviewForm.owner_review}
                  onChange={(e) => setReviewForm({...reviewForm, owner_review: e.target.value})}
                  rows={3}
                />
              </div>

              {/* Submit Button */}
              <div className="flex gap-2 justify-end">
                <Button type="button" variant="outline" onClick={() => setShowReviewDialog(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={loading}>
                  {loading ? 'Submitting...' : 'Submit Review'}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Boost Selection Modal */}
      <BoostSelectionModal
        open={showBoostModal}
        onClose={() => setShowBoostModal(false)}
        boostType={selectedBoostType}
        boostPricing={boostPricing}
        myEquipment={myEquipment}
        onSelect={(equipmentId) => {
          setShowBoostModal(false)
          handleBoostPurchase(equipmentId, selectedBoostType)
        }}
      />

    </div>
    </SavedProvider>
  )
}

export default App
