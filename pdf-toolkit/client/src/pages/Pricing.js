import PageHeading from '../components/PageHeading';
import {useCapabilities} from '../context/CapabilitiesContext';
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { useAuth } from '../context/AuthContext';
import { paymentAPI } from '../services/api';
import { FiCheck, FiX } from 'react-icons/fi';

const Pricing = () => {
  const { user, isAuthenticated } = useAuth();
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const capabilities=useCapabilities();

  const handleUpgrade = async () => {
    if (!isAuthenticated) {
      toast.info('Please login or create an account to upgrade');
      navigate('/register');
      return;
    }

    if (user?.isPremium) {
      toast.info('You already have an active premium subscription');
      return;
    }

    setLoading(true);
    try {
      const { url } = await paymentAPI.createCheckout();
      window.location.href = url; // Redirect to Flutterwave checkout
    } catch (error) {
      toast.error('Failed to create checkout session');
    } finally {
      setLoading(false);
    }
  };

  const features = {
    free: [
      { text: `${capabilities.free.conversionsPerHour} conversions per hour`, included: true },
      { text: 'All conversion tools', included: true },
      { text: `${capabilities.free.maxFileBytes/1048576}MB combined upload limit`, included: true },
      { text: 'Watch ads for conversions', included: true },
      { text: '1-hour temporary storage', included: true },
      { text: 'Unlimited conversions', included: false },
      { text: 'No ads', included: false },
      { text: `${capabilities.premium.maxFileBytes/1048576}MB combined upload limit`, included: false },
      { text: 'Cloud storage (30 days)', included: true },
    ],
    premium: [
      { text: 'Unlimited conversions', included: true },
      { text: 'All conversion tools', included: true },
      { text: `${capabilities.premium.maxFileBytes/1048576}MB combined upload limit`, included: true },
      { text: 'No ads, ad-free experience', included: true },
      { text: `Cloud storage (${capabilities.premium.retentionDays} days)`, included: true },
      { text: `Combine up to ${capabilities.premium.maxFiles} PDFs or images`, included: true },
      { text: 'Priority in background processing', included: true },
      { text: 'Email support (24hr response)', included: true },
    ],
  };

  const faqs = [
    {
      q: 'Can I cancel anytime?',
      a: 'Yes, you can cancel your subscription at any time from your dashboard. You\'ll retain access until the end of your billing period.',
    },
    {
      q: 'Is my payment secure?',
      a: 'Absolutely! All payments are processed securely through Flutterwave. We never store your card information.',
    },
    {
      q: 'What happens after I cancel?',
      a: 'You\'ll retain premium access until the end of your current billing period, then your account will revert to the free plan.',
    },
    {
      q: 'Do you offer refunds?',
      a: 'Yes, we offer a 7-day money-back guarantee. Contact us within 7 days of your purchase for a full refund.',
    },
  ];

  return (
    <div className="info-page pricing-page">
      <div className="page-container">
        <PageHeading eyebrow="A PLAN FOR YOUR PAPERWORK" title="Start free. Make room for more." description="All your PDF essentials, with a little extra when you need it." />
        <div className="pricing-grid">
          <section className="plan-card" aria-labelledby="free-plan-title">
            <span className="eyebrow">THE EVERYDAY ESSENTIALS</span>
            <h2 id="free-plan-title">Free</h2>
            <p className="plan-description">For the occasional file and the everyday fix.</p>
            <div className="plan-price">$0<span>/ month</span></div>
            <ul className="plan-features">
              {features.free.map((feature,index)=><li key={index} className={feature.included?'':'plan-unavailable'}>
                {feature.included?<FiCheck aria-hidden="true" />:<FiX aria-hidden="true" />}<span>{feature.text}{!feature.included&&<span className="sr-only"> (not included)</span>}</span>
              </li>)}
            </ul>
            {isAuthenticated&&!user?.isPremium?<button className="btn-secondary w-full" disabled>Current plan</button>:<Link to={isAuthenticated?'/#tools':'/register'} className="btn-secondary w-full">{isAuthenticated?'Explore free tools':'Get started free'}</Link>}
          </section>
          <section className="plan-card plan-card-featured" aria-labelledby="premium-plan-title">
            <span className="plan-badge">A little more possibility</span>
            <span className="eyebrow">MORE ROOM TO WORK</span>
            <h2 id="premium-plan-title">Premium</h2>
            <p className="plan-description">For bigger files, busy days, and fewer interruptions.</p>
            <div className="plan-price">$5<span>/ month</span></div>
            <ul className="plan-features">{features.premium.map((feature,index)=><li key={index}><FiCheck aria-hidden="true" /><span>{feature.text}</span></li>)}</ul>
            <button onClick={handleUpgrade} disabled={loading||user?.isPremium} className="btn-primary w-full">{loading?'Processing...':user?.isPremium?'Current plan':'Make room with Premium'}</button>
          </section>
        </div>
        <p className="plan-reassurance">7-day money-back guarantee. Cancel anytime.</p>
        <section className="pricing-faq" aria-labelledby="pricing-questions">
          <span className="eyebrow">GOOD TO KNOW</span>
          <h2 id="pricing-questions">A few things you might be wondering.</h2>
          <div>{faqs.map(faq=><details key={faq.q}><summary>{faq.q}</summary><p>{faq.a}</p></details>)}</div>
        </section>
      </div>
    </div>
  );
};

export default Pricing;
