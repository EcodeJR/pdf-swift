import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { FiCheck, FiClock, FiAlertCircle } from 'react-icons/fi';
import { GridPattern } from '../components/GridPattern';
import { paymentAPI } from '../services/api';

const Success = () => {
  const { refreshUser } = useAuth();
  const [searchParams] = useSearchParams();
  const [verifying, setVerifying] = useState(true);
  const [verificationError, setVerificationError] = useState('');

  const queryString = searchParams.toString();

  useEffect(() => {
    const verifyPayment = async () => {
      const params = new URLSearchParams(queryString);
      const transactionId = params.get('transaction_id');
      const txRef = params.get('tx_ref');
      const status = String(params.get('status') || '').toLowerCase();

      try {
        if (status && !['successful', 'completed', 'succeeded'].includes(status)) {
          setVerificationError('Payment was not completed. Please try again.');
          return;
        }

        if (transactionId) {
          await paymentAPI.verifyTransaction(transactionId, txRef);
        }

        const profile=await refreshUser();
        if(!profile?.isPremium) setVerificationError('Premium access is not active yet. If you completed payment, refresh this page shortly.');
      } catch (error) {
        setVerificationError(error.response?.data?.message || 'We could not verify your payment yet. Please refresh this page in a moment.');
      } finally {
        setVerifying(false);
      }
    };

    verifyPayment();
  }, [refreshUser, queryString]);

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center py-12 px-4">
      <GridPattern
        className="absolute inset-0 stroke-primary-200/40 [mask-image:radial-gradient(white,transparent_85%)]"
        width={60}
        height={60}
      />
      <div className="max-w-md w-full text-center">
        <div className="bg-white rounded-lg shadow-xl p-8">
          {/* Success Icon */}
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
            {verifying?<FiClock className="w-12 h-12 text-primary-600" />:verificationError?<FiAlertCircle className="w-12 h-12 text-amber-700" />:<FiCheck className="w-12 h-12 text-green-600" />}
          </div>

          {/* Title */}
          <h1 className="text-3xl font-extrabold text-gray-900 mb-4">
            {verifying ? 'Checking your payment' : verificationError ? 'Payment needs a second look' : 'Welcome to Premium!'}
          </h1>

          {/* Description */}
          {verifying ? (
            <p role="status" className="text-gray-600 mb-8">Verifying your payment, please wait...</p>
          ) : verificationError ? (
            <p role="alert" className="text-red-600 mb-8">{verificationError}</p>
          ) : (
            <p className="text-gray-600 mb-8">Your subscription is now active. Thank you for upgrading!</p>
          )}

          {/* Benefits List */}
          {!verifying&&!verificationError&&<div className="bg-blue-50 rounded-lg p-6 mb-8 text-left">
            <h2 className="font-bold text-gray-900 mb-4">Your Premium Benefits:</h2>
            <ul className="space-y-2 text-sm text-gray-700">
              <li className="flex items-start">
                <span className="text-green-500 mr-2">✓</span>
                Unlimited conversions (no hourly limit)
              </li>
              <li className="flex items-start">
                <span className="text-green-500 mr-2">✓</span>
                50MB file size limit (5x larger)
              </li>
              <li className="flex items-start">
                <span className="text-green-500 mr-2">✓</span>
                No ads anywhere on the platform
              </li>
              <li className="flex items-start">
                <span className="text-green-500 mr-2">✓</span>
                Cloud storage for 30 days
              </li>
              <li className="flex items-start">
                <span className="text-green-500 mr-2">✓</span>
                Batch processing (up to 20 files)
              </li>
              <li className="flex items-start">
                <span className="text-green-500 mr-2">✓</span>
                Priority processing speed
              </li>
              <li className="flex items-start">
                <span className="text-green-500 mr-2">✓</span>
                Email support within 24 hours
              </li>
            </ul>
          </div>}

          {/* CTA Button */}
          <Link
            to={verificationError ? '/pricing' : '/dashboard'}
            className="inline-block w-full py-3 px-6 bg-primary-600 text-white rounded-lg font-bold hover:bg-primary-700 transition"
          >
            {verificationError ? 'Back to Pricing' : 'Go to Dashboard'}
          </Link>

          <p className="text-sm text-gray-500 mt-4">
            You can manage your plan from account settings.
          </p>
        </div>
      </div>
    </div>
  );
};

export default Success;
