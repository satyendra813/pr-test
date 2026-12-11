import Link from 'next/link';
import Image from 'next/image';
import FeaturedStories from '@/components/home/FeaturedStories';

export default function Home() {
  return (
    <div className="page-transition">
      {/* Hero Section */}
      <section className="py-5 text-center position-relative" style={{
        background: 'linear-gradient(135deg, var(--primary) 0%, var(--secondary) 100%)',
        minHeight: '500px'
      }}>
        <div className="container py-5">
          <div className="row py-5">
            <div className="col-lg-8 mx-auto text-white">
              <h1 className="display-4 fw-bold mb-4">Where Every Story Leaves an Echo</h1>
              <p className="lead mb-4">
                Create and share your stories enhanced with AI-generated imagery and brought to life with text-to-speech narration.
              </p>
              <div className="d-flex justify-content-center gap-3">
                <Link href="/register" className="btn btn-light btn-lg px-4">
                  Start Writing
                </Link>
                <Link href="/stories" className="btn btn-outline-light btn-lg px-4">
                  Explore Stories
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Decorative elements */}
        <div className="position-absolute bottom-0 start-0 w-100 overflow-hidden" style={{ height: '70px' }}>
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 120" preserveAspectRatio="none" style={{
            height: '70px',
            width: '100%',
            fill: 'var(--bs-body-bg)'
          }}>
            <path d="M985.66,92.83C906.67,72,823.78,31,743.84,14.19c-82.26-17.34-168.06-16.33-250.45.39-57.84,11.73-114,31.07-172,41.86A600.21,600.21,0,0,1,0,27.35V120H1200V95.8C1132.19,118.92,1055.71,111.31,985.66,92.83Z"></path>
          </svg>
        </div>
      </section>

      {/* How It Works Section */}
      <section className="py-5 bg-light" data-bs-theme="auto">
        <div className="container py-4">
          <h2 className="text-center mb-5">How EchoVerse Works</h2>

          <div className="row g-4">
            <div className="col-md-4">
              <div className="card h-100 border-0 shadow-sm">
                <div className="card-body text-center p-4">
                  <div className="rounded-circle bg-primary bg-opacity-10 p-3 d-inline-flex mb-3">
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-pencil-fill text-primary fs-3" viewBox="0 0 16 16">
                      <path d="M12.854.146a.5.5 0 0 0-.707 0L10.5 1.793 14.207 5.5l1.647-1.646a.5.5 0 0 0 0-.708zm.646 6.061L9.793 2.5 3.293 9H3.5a.5.5 0 0 1 .5.5v.5h.5a.5.5 0 0 1 .5.5v.5h.5a.5.5 0 0 1 .5.5v.5h.5a.5.5 0 0 1 .5.5v.207zm-7.468 7.468A.5.5 0 0 1 6 13.5V13h-.5a.5.5 0 0 1-.5-.5V12h-.5a.5.5 0 0 1-.5-.5V11h-.5a.5.5 0 0 1-.5-.5V10h-.5a.5.5 0 0 1-.175-.032l-.179.178a.5.5 0 0 0-.11.168l-2 5a.5.5 0 0 0 .65.65l5-2a.5.5 0 0 0 .168-.11z" />
                    </svg>
                  </div>
                  <h3 className="card-title h5">Write Your Story</h3>
                  <p className="card-text">Craft your narrative using our intuitive editor. Express yourself freely and let your creativity flow.</p>
                </div>
              </div>
            </div>

            <div className="col-md-4">
              <div className="card h-100 border-0 shadow-sm">
                <div className="card-body text-center p-4">
                  <div className="rounded-circle bg-primary bg-opacity-10 p-3 d-inline-flex mb-3">
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-image-fill text-primary fs-3" viewBox="0 0 16 16">
                      <path d="M.002 3a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-12a2 2 0 0 1-2-2zm1 9v1a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5l-3.777-1.947a.5.5 0 0 0-.577.093l-3.71 3.71-2.66-1.772a.5.5 0 0 0-.63.062zm5-6.5a1.5 1.5 0 1 0-3 0 1.5 1.5 0 0 0 3 0" />
                    </svg>
                  </div>
                  <h3 className="card-title h5">AI Generates Images</h3>
                  <p className="card-text">Our AI analyzes your story and creates relevant images that are placed strategically throughout your text.</p>
                </div>
              </div>
            </div>

            <div className="col-md-4">
              <div className="card h-100 border-0 shadow-sm">
                <div className="card-body text-center p-4">
                  <div className="rounded-circle bg-primary bg-opacity-10 p-3 d-inline-flex mb-3">
                    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-volume-up-fill text-primary fs-3" viewBox="0 0 16 16">
                      <path d="M11.536 14.01A8.47 8.47 0 0 0 14.026 8a8.47 8.47 0 0 0-2.49-6.01l-.708.707A7.48 7.48 0 0 1 13.025 8c0 2.071-.84 3.946-2.197 5.303z" />
                      <path d="M10.121 12.596A6.48 6.48 0 0 0 12.025 8a6.48 6.48 0 0 0-1.904-4.596l-.707.707A5.48 5.48 0 0 1 11.025 8a5.48 5.48 0 0 1-1.61 3.89z" />
                      <path d="M8.707 11.182A4.5 4.5 0 0 0 10.025 8a4.5 4.5 0 0 0-1.318-3.182L8 5.525A3.5 3.5 0 0 1 9.025 8 3.5 3.5 0 0 1 8 10.475zM6.717 3.55A.5.5 0 0 1 7 4v8a.5.5 0 0 1-.812.39L3.825 10.5H1.5A.5.5 0 0 1 1 10V6a.5.5 0 0 1 .5-.5h2.325l2.363-1.89a.5.5 0 0 1 .529-.06" />
                    </svg>
                  </div>
                  <h3 className="card-title h5">Listen to Narration</h3>
                  <p className="card-text">Your story comes alive with text-to-speech narration in authentic Indian accents that readers can play or pause.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Stories Section */}
      <section className="py-5">
        <div className="container py-4">
          <div className="d-flex justify-content-between align-items-center mb-4">
            <h2>Featured Stories</h2>
            <Link href="/stories" className="btn btn-outline-primary">
              View All
            </Link>
          </div>

          <FeaturedStories />
        </div>
      </section>

      {/* Call to Action */}
      <section className="py-5 bg-primary text-white">
        <div className="container py-4 text-center">
          <h2 className="mb-3">Ready to share your story with the world?</h2>
          <p className="lead mb-4">Join our community of storytellers and see your words transform into immersive experiences.</p>
          <Link href="/register" className="btn btn-light btn-lg px-4">
            Get Started Now
          </Link>
        </div>
      </section>
    </div>
  );
}